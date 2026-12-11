"""Hermetic tests for harness optimization: compaction, cooldowns, and Ollama fallback."""

from __future__ import annotations

from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from src import db, gateway, harness_opt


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


def test_model_cooldown_tracker_reorders_fallbacks() -> None:
    """Cooled-down models are moved behind healthy fallbacks without dropping them."""
    tracker = harness_opt.ModelCooldownTracker(default_ttl_seconds=60.0)
    tracker.record_failure("anthropic/claude-sonnet-4")

    ordered = tracker.prioritize_healthy(
        ["anthropic/claude-sonnet-4", "google/gemini-2.5-pro", "deepseek/deepseek-r1"]
    )
    assert ordered == [
        "google/gemini-2.5-pro",
        "deepseek/deepseek-r1",
        "anthropic/claude-sonnet-4",
    ]
    tracker.record_success("anthropic/claude-sonnet-4")
    assert tracker.is_cooled_down("anthropic/claude-sonnet-4") is False


def test_ollama_fallback_on_hard_cap_for_fast_route(tmp_path: Path, monkeypatch) -> None:
    """When monthly hard cap is hit on router/fast, gateway falls back to local Ollama at $0."""
    db_path = tmp_path / "gateway.db"
    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "monthly_cap_usd", 1.0)
    monkeypatch.setattr(gateway.settings, "ollama_base_url", "http://127.0.0.1:11434/v1")
    monkeypatch.setattr(gateway.settings, "ollama_fallback_model", "qwen2.5-coder:7b")
    monkeypatch.setitem(
        gateway.profiles,
        "router/fast",
        gateway.profiles["router/fast"].model_copy(update={"paid": True}),
    )

    db.record_request(
        db_path,
        role="router/coding",
        model="anthropic/claude-sonnet-4",
        cost_usd=2.0,
    )

    captured: dict[str, str] = {}

    def _mock_ollama(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        return httpx.Response(
            200,
            json={
                "id": "ollama-1",
                "model": "qwen2.5-coder:7b",
                "choices": [{"message": {"role": "assistant", "content": "local ok"}}],
            },
        )

    monkeypatch.setattr(gateway.app.state, "upstream_transport", httpx.MockTransport(_mock_ollama))

    client = TestClient(gateway.app)
    res = client.post(
        "/v1/chat/completions",
        headers={"Authorization": f"Bearer {gateway.settings.gateway_api_key}"},
        json={"model": "router/fast", "messages": [{"role": "user", "content": "hi"}]},
    )
    assert res.status_code == 200
    assert res.headers.get("X-Orp-Provider") == "ollama-local"
    assert captured["url"] == "http://127.0.0.1:11434/v1/chat/completions"
    assert res.json()["choices"][0]["message"]["content"] == "local ok"


def test_optimize_prompt_uses_free_model_and_parses_structured_output(
    tmp_path: Path, monkeypatch
) -> None:
    """POST /api/chat/optimize-prompt uses a $0 free model, redacts secrets, and returns JSON."""
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "master_brain_cache.json").write_text(
        '{"categories":{"free":{"top":[{"id":"qwen/qwen3-coder:free","is_free":true}]}}}',
        encoding="utf-8",
    )
    monkeypatch.setattr(gateway.settings, "data_dir", data_dir)

    seen: dict[str, object] = {}

    def _mock_or(request: httpx.Request) -> httpx.Response:
        import json as _json

        payload = _json.loads(request.content.decode("utf-8"))
        seen["model"] = payload["model"]
        seen["user_msg"] = payload["messages"][1]["content"]
        return httpx.Response(
            200,
            json={
                "id": "gen-opt-1",
                "model": "qwen/qwen3-coder:free",
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": (
                                "```json\n"
                                '{"optimized_prompt":"Refactor auth middleware and add pytest.",'
                                '"clarifying_questions":["Should 401 include WWW-Authenticate?"],'
                                '"rationale":"Added concrete scope and test requirement."}\n'
                                "```"
                            ),
                        }
                    }
                ],
            },
        )

    monkeypatch.setattr(gateway.app.state, "upstream_transport", httpx.MockTransport(_mock_or))
    client = TestClient(gateway.app)
    headers = {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}

    unauth = client.post("/api/chat/optimize-prompt", json={"draft": "fix auth"})
    assert unauth.status_code == 401

    empty = client.post("/api/chat/optimize-prompt", headers=headers, json={"draft": "   "})
    assert empty.status_code == 400

    res = client.post(
        "/api/chat/optimize-prompt",
        headers=headers,
        json={
            "draft": "fix auth with token sk-or-v1-secret1234567890",
            "target_model": "router/coding",
            "attached_labels": ["src/gateway.py"],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert seen["model"] == "qwen/qwen3-coder:free"
    assert "sk-or-v1-secret1234567890" not in str(seen["user_msg"])
    assert body["optimized_prompt"] == "Refactor auth middleware and add pytest."
    assert body["clarifying_questions"] == ["Should 401 include WWW-Authenticate?"]
    assert body["model_used"] == "qwen/qwen3-coder:free"
