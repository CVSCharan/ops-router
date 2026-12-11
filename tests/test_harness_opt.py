"""Hermetic tests for harness optimization: stale tool compaction and KV-cache prefix stability."""

from __future__ import annotations

from src import gateway, harness_opt


def test_compact_stale_tool_messages_preserves_system_and_recent_turns() -> None:
    """Older oversized tool outputs are compacted middle-out; system & recent turns stay intact."""
    huge_old_log = "HEADER_LINE\n" + ("x" * 3000) + "\nFOOTER_LINE"
    huge_recent_log = "RECENT_START\n" + ("y" * 2500) + "\nRECENT_END"

    messages = [
        {"role": "system", "content": "Immutable system prompt"},
        {"role": "user", "content": "Run tests"},
        {"role": "tool", "content": huge_old_log},
        {"role": "assistant", "content": "Fixing first failure"},
        {"role": "user", "content": "Run again"},
        {"role": "tool", "content": huge_recent_log},
        {"role": "assistant", "content": "Done"},
    ]

    compacted, saved = harness_opt.compact_stale_tool_messages(
        messages, keep_recent_non_system=4, max_chars=1800
    )

    assert saved > 1000
    # Original list untouched
    assert messages[2]["content"] == huge_old_log
    # System untouched
    assert compacted[0]["content"] == "Immutable system prompt"
    # Old tool output compacted with head + marker + tail
    assert "HEADER_LINE" in compacted[2]["content"]
    assert "FOOTER_LINE" in compacted[2]["content"]
    assert "compacted" in compacted[2]["content"]
    assert len(compacted[2]["content"]) < len(huge_old_log)
    # Recent tool output (within last 4 non-system messages) preserved verbatim
    assert compacted[5]["content"] == huge_recent_log


def test_stabilize_cache_prefix_orders_system_and_adds_cache_control() -> None:
    """System messages are grouped at the top with ephemeral cache_control on the prefix end."""
    messages = [
        {"role": "user", "content": "Hello"},
        {"role": "system", "content": "Core instructions"},
        {"role": "assistant", "content": "Hi"},
    ]
    stabilized = harness_opt.stabilize_cache_prefix(messages)
    assert stabilized[0]["role"] == "system"
    assert stabilized[0]["content"] == [
        {
            "type": "text",
            "text": "Core instructions",
            "cache_control": {"type": "ephemeral"},
        }
    ]
    assert stabilized[1]["role"] == "user"
    assert stabilized[2]["role"] == "assistant"


def test_resolve_payload_respects_compact_stale_tools_flag(monkeypatch) -> None:
    """_resolve_payload compacts stale tool outputs only when settings.compact_stale_tools=True."""
    huge_old_log = "A" * 3000
    body = {
        "model": "router/coding",
        "messages": [
            {"role": "system", "content": "Sys"},
            {"role": "tool", "content": huge_old_log},
            {"role": "user", "content": "1"},
            {"role": "assistant", "content": "2"},
            {"role": "user", "content": "3"},
            {"role": "assistant", "content": "4"},
        ],
    }

    monkeypatch.setattr(gateway.settings, "compact_stale_tools", True)
    payload_on, _, _, _ = gateway._resolve_payload(body)
    assert len(payload_on["messages"][1]["content"]) < len(huge_old_log)

    monkeypatch.setattr(gateway.settings, "compact_stale_tools", False)
    payload_off, _, _, _ = gateway._resolve_payload(body)
    assert payload_off["messages"][1]["content"] == huge_old_log
