"""Zero-cost local heuristic router for router/auto."""

from __future__ import annotations

from typing import Any


def _extract_messages_text(messages: list[dict[str, Any]]) -> str:
    """Flatten string content from chat messages without mutating inputs."""
    parts: list[str] = []
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, str):
            parts.append(content)
        elif isinstance(content, list):
            for item in content:
                if isinstance(item, dict) and isinstance(item.get("text"), str):
                    parts.append(item["text"])
    return "\n".join(parts)


def _latest_user_text(messages: list[Any]) -> str:
    """Return text of the most recent user message, if any."""
    for msg in reversed(messages):
        if not isinstance(msg, dict) or msg.get("role") != "user":
            continue
        return _extract_messages_text([msg])
    return ""


def _has_code_cues(text: str) -> bool:
    lowered = text.lower()
    return ("```" in text) or ("diff --git" in lowered) or ("traceback" in lowered)


def classify_auto_role(body: dict[str, Any], mode: str | None = None) -> str:
    """Route router/auto requests to a concrete profile using zero-cost local rules.

    Rules (0 extra tokens, <5ms):
    1. FIM-shaped requests (suffix present or mode=autocomplete) -> router/autocomplete
    2. Requests with tools or explicit code/act mode -> router/coding
    3. Multi-turn short utility follow-ups (<180 chars, no tools/code cues) -> router/fast
    4. Code/diff/traceback cues -> router/coding
    5. Plan/architect mode or long prompts without tools (>=800 chars) -> router/plan
    6. Short utility prompts -> router/fast
    """
    normalized_mode = (mode or "").strip().lower()

    if body.get("suffix") is not None or normalized_mode == "autocomplete":
        return "router/autocomplete"

    messages = body.get("messages") or []
    msg_list = messages if isinstance(messages, list) else []
    has_tools = bool(body.get("tools"))

    if has_tools or normalized_mode in {"code", "act"}:
        return "router/coding"

    has_prior_assistant = any(
        isinstance(m, dict) and m.get("role") == "assistant" for m in msg_list
    )
    latest_text = _latest_user_text(msg_list)
    if (
        has_prior_assistant
        and normalized_mode not in {"plan", "architect"}
        and 0 < len(latest_text.strip()) < 180
        and not _has_code_cues(latest_text)
    ):
        return "router/fast"

    text = _extract_messages_text(msg_list)
    if _has_code_cues(text):
        return "router/coding"

    if normalized_mode in {"plan", "architect"} or len(text) >= 800:
        return "router/plan"

    return "router/fast"
