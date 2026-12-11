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


def classify_auto_role(body: dict[str, Any], mode: str | None = None) -> str:
    """Route router/auto requests to a concrete profile using zero-cost local rules.

    Rules (0 extra tokens, <5ms):
    1. FIM-shaped requests (suffix present or mode=autocomplete) -> router/autocomplete
    2. Requests with tools, code/act mode, or code/diff/traceback cues -> router/coding
    3. Plan/architect mode or long prompts without tools (>=800 chars) -> router/plan
    4. Short utility prompts -> router/fast
    """
    normalized_mode = (mode or "").strip().lower()

    if body.get("suffix") is not None or normalized_mode == "autocomplete":
        return "router/autocomplete"

    messages = body.get("messages") or []
    text = _extract_messages_text(messages) if isinstance(messages, list) else ""
    lowered = text.lower()

    has_tools = bool(body.get("tools"))
    code_cues = ("```" in text) or ("diff --git" in lowered) or ("traceback" in lowered)
    if has_tools or normalized_mode in {"code", "act"} or code_cues:
        return "router/coding"

    if normalized_mode in {"plan", "architect"} or len(text) >= 800:
        return "router/plan"

    return "router/fast"
