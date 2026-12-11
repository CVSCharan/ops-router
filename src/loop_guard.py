"""Hash-based loop detection to prevent repeated failed tool calls or edit diffs."""

from __future__ import annotations

import hashlib
import json
from collections import defaultdict
from typing import Any

LOOP_REPEAT_THRESHOLD = 3
_WINDOW_SIZE = 10


def extract_turn_signature(messages: list[dict[str, Any]]) -> str | None:
    """Hash the latest assistant tool_calls or edit diff block, if present."""
    for msg in reversed(messages):
        if msg.get("role") != "assistant":
            continue

        tool_calls = msg.get("tool_calls")
        if isinstance(tool_calls, list) and tool_calls:
            normalized = []
            for tc in tool_calls:
                fn = tc.get("function") if isinstance(tc, dict) else {}
                fn = fn if isinstance(fn, dict) else {}
                normalized.append(
                    {
                        "name": str(fn.get("name", "")),
                        "arguments": str(fn.get("arguments", "")),
                    }
                )
            raw = json.dumps(normalized, sort_keys=True, separators=(",", ":"))
            return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]

        content = msg.get("content")
        if isinstance(content, str) and any(
            marker in content for marker in ("```", "<<<<<<<", "--- ", "+++ ")
        ):
            normalized_text = " ".join(content.split())
            return hashlib.sha256(normalized_text.encode("utf-8")).hexdigest()[:16]

        return None

    return None


class LoopGuard:
    """Tracks per-session tool-call / diff hashes to detect retry loops."""

    def __init__(self, threshold: int = LOOP_REPEAT_THRESHOLD) -> None:
        self.threshold = threshold
        self._history: dict[str, list[str]] = defaultdict(list)
        self._escalated: dict[str, set[str]] = defaultdict(set)

    def reset(self) -> None:
        """Clear all tracked session state (used in tests)."""
        self._history.clear()
        self._escalated.clear()

    def check(self, session_id: str, messages: list[dict[str, Any]]) -> tuple[str | None, str]:
        """Return (repeat_hash, action) where action is 'ok', 'escalate', or 'halt'."""
        sig = extract_turn_signature(messages)
        if sig is None:
            return None, "ok"

        history = self._history[session_id]
        history.append(sig)
        if len(history) > _WINDOW_SIZE:
            del history[:-_WINDOW_SIZE]

        if history.count(sig) < self.threshold:
            return sig, "ok"

        if sig not in self._escalated[session_id]:
            self._escalated[session_id].add(sig)
            return sig, "escalate"

        return sig, "halt"
