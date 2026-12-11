"""Agent harness optimization: KV-cache prefix stabilization and stale tool-output compaction."""

from __future__ import annotations

from typing import Any

_HEAD_CHARS = 700
_TAIL_CHARS = 700


def _compact_text(text: str, max_chars: int) -> tuple[str, int]:
    """Compact oversized text middle-out, returning (compacted_text, chars_saved)."""
    if len(text) <= max_chars:
        return text, 0
    omitted = len(text) - (_HEAD_CHARS + _TAIL_CHARS)
    if omitted <= 120:
        return text, 0
    marker = f"\n... [compacted {omitted} chars by ORP harness] ...\n"
    compacted = f"{text[:_HEAD_CHARS]}{marker}{text[-_TAIL_CHARS:]}"
    saved = max(0, len(text) - len(compacted))
    return compacted, saved


def compact_stale_tool_messages(
    messages: Any,
    *,
    keep_recent_non_system: int = 4,
    max_chars: int = 1800,
) -> tuple[Any, int]:
    """Compact oversized tool outputs older than recent turns without mutating system prefixes."""
    if not isinstance(messages, list) or not messages:
        return messages, 0

    non_system_indices = [
        i for i, m in enumerate(messages) if isinstance(m, dict) and m.get("role") != "system"
    ]
    protected = (
        set(non_system_indices[-keep_recent_non_system:]) if keep_recent_non_system > 0 else set()
    )

    total_saved = 0
    updated: list[Any] = []
    for idx, msg in enumerate(messages):
        if not isinstance(msg, dict) or idx in protected or msg.get("role") == "system":
            updated.append(msg)
            continue

        role = msg.get("role")
        if role == "tool" and isinstance(msg.get("content"), str):
            new_text, saved = _compact_text(msg["content"], max_chars)
            if saved > 0:
                msg_copy = dict(msg)
                msg_copy["content"] = new_text
                updated.append(msg_copy)
                total_saved += saved
                continue

        updated.append(msg)

    return updated, total_saved


def stabilize_cache_prefix(messages: Any) -> Any:
    """Keep system messages at the top and attach ephemeral cache_control to the prefix end."""
    if not isinstance(messages, list) or not messages:
        return messages

    system_msgs: list[dict[str, Any]] = []
    other_msgs: list[Any] = []
    for msg in messages:
        if isinstance(msg, dict) and msg.get("role") == "system":
            system_msgs.append(dict(msg))
        else:
            other_msgs.append(msg)

    if not system_msgs:
        return messages

    last_sys = system_msgs[-1]
    content = last_sys.get("content")
    if isinstance(content, str) and content:
        last_sys["content"] = [
            {
                "type": "text",
                "text": content,
                "cache_control": {"type": "ephemeral"},
            }
        ]
    elif isinstance(content, list) and content:
        parts = [dict(p) if isinstance(p, dict) else p for p in content]
        if isinstance(parts[-1], dict) and "cache_control" not in parts[-1]:
            parts[-1]["cache_control"] = {"type": "ephemeral"}
        last_sys["content"] = parts

    return [*system_msgs, *other_msgs]
