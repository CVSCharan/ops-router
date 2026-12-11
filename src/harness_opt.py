"""Agent harness optimization: KV-cache prefix stabilization and stale tool-output compaction."""

from __future__ import annotations

import json
import re
import time
from typing import Any

_HEAD_CHARS = 700
_TAIL_CHARS = 700
_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


def pick_free_optimizer_model(snapshot: dict[str, Any]) -> str:
    """Select the highest-ranked $0 free model from Master Brain, defaulting to openrouter/free."""
    free_top = ((snapshot.get("categories") or {}).get("free") or {}).get("top") or []
    for item in free_top:
        if isinstance(item, dict) and item.get("id") and item.get("is_free", True):
            return str(item["id"])
    return "openrouter/free"


def parse_optimizer_response(raw_text: str, fallback_draft: str) -> dict[str, Any]:
    """Parse structured JSON from the free optimizer model with graceful plain-text fallback."""
    cleaned = _FENCE_RE.sub("", raw_text.strip()).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict) and isinstance(parsed.get("optimized_prompt"), str):
            questions = parsed.get("clarifying_questions") or []
            clean_q = [str(q).strip() for q in questions if str(q).strip()][:3]
            return {
                "optimized_prompt": parsed["optimized_prompt"].strip() or fallback_draft,
                "clarifying_questions": clean_q,
                "rationale": str(parsed.get("rationale") or "").strip(),
            }
    except (json.JSONDecodeError, TypeError, ValueError):
        pass

    return {
        "optimized_prompt": cleaned or fallback_draft,
        "clarifying_questions": [],
        "rationale": "",
    }


class ModelCooldownTracker:
    """In-memory cooldown tracker to deprioritize models after upstream failures or loop halts."""

    def __init__(self, default_ttl_seconds: float = 120.0) -> None:
        self.default_ttl_seconds = default_ttl_seconds
        self._cooldown_until: dict[str, float] = {}

    def reset(self) -> None:
        """Clear all cooldown entries (used in tests)."""
        self._cooldown_until.clear()

    def record_failure(self, model: str, ttl_seconds: float | None = None) -> None:
        """Put a model on temporary cooldown."""
        if not model:
            return
        ttl = self.default_ttl_seconds if ttl_seconds is None else max(0.0, ttl_seconds)
        self._cooldown_until[model] = time.monotonic() + ttl

    def record_success(self, model: str) -> None:
        """Clear cooldown on a successful response."""
        self._cooldown_until.pop(model, None)

    def is_cooled_down(self, model: str) -> bool:
        """Return True if the model is currently in cooldown."""
        until = self._cooldown_until.get(model)
        if until is None:
            return False
        if time.monotonic() >= until:
            self._cooldown_until.pop(model, None)
            return False
        return True

    def prioritize_healthy(self, candidates: list[str]) -> list[str]:
        """Order healthy models ahead of cooled-down ones while preserving relative order."""
        healthy = [m for m in candidates if not self.is_cooled_down(m)]
        cooled = [m for m in candidates if self.is_cooled_down(m)]
        return [*healthy, *cooled]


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
