"""Hermetic tests for the OpenAI /v1/responses adapter (OpenCode / Codex CLI)."""

from __future__ import annotations

import httpx
from fastapi.testclient import TestClient

from src import db, gateway
from src.responses_adapter import openai_to_responses_response, responses_to_openai_request


def test_responses_request_and_response_translation():
    req = responses_to_openai_request(
        {
            "model": "router/coding",
            "instructions": "Be concise.",
            "input": "Write add(a, b) in Python",
            "max_output_tokens": 256,
            "tools": [
                {
                    "type": "function",
                    "name": "read_file",
                    "description": "Read a file",
                    "parameters": {"type": "object", "properties": {"path": {"type": "string"}}},
                }
            ],
        }
    )
    assert req["model"] == "router/coding"
    assert req["max_tokens"] == 256
    assert req["messages"][0] == {"role": "system", "content": "Be concise."}
    assert req["messages"][1] == {"role": "user", "content": "Write add(a, b) in Python"}
    assert req["tools"][0]["function"]["name"] == "read_file"

    resp = openai_to_responses_response(
        {
            "model": "anthropic/claude-sonnet-4",
            "choices": [
                {"message": {"role": "assistant", "content": "def add(a, b): return a + b"}}
            ],
            "usage": {"prompt_tokens": 12, "completion_tokens": 8},
        },
        requested_model="router/coding",
    )
    assert resp["object"] == "response"
    assert resp["output_text"] == "def add(a, b): return a + b"
    assert resp["usage"]["total_tokens"] == 20


def test_v1_responses_endpoint_roundtrip(tmp_path, monkeypatch):
    db_path = tmp_path / "gateway.db"
    db.init_db(db_path)
    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "gateway_api_key", "test-gw-key")
    monkeypatch.setattr(gateway.settings, "openrouter_api_key", "sk-or-test")
    monkeypatch.setattr(gateway.settings, "monthly_cap_usd", 15.0)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/chat/completions"):
            return httpx.Response(
                200,
                json={
                    "id": "gen-resp-1",
                    "model": "qwen/qwen-2.5-coder-32b-instruct",
                    "choices": [
                        {"message": {"role": "assistant", "content": "ok"}, "finish_reason": "stop"}
                    ],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": 12},
                },
            )
        return httpx.Response(404, json={"error": "not found"})

    monkeypatch.setattr(
        gateway.app.state,
        "upstream_transport",
        httpx.MockTransport(handler),
        raising=False,
    )
    client = TestClient(gateway.app)
    r = client.post(
        "/v1/responses",
        headers={"Authorization": "Bearer test-gw-key"},
        json={"model": "router/coding", "input": "ping"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["object"] == "response"
    assert body["output_text"] == "ok"

    s = client.post(
        "/v1/responses",
        headers={"Authorization": "Bearer test-gw-key"},
        json={"model": "router/coding", "input": "ping", "stream": True},
    )
    assert s.status_code == 200
    assert "response.created" in s.text
    assert "response.completed" in s.text
