"""Hermetic tests for Custom AI Providers registry and custom:<id>/<model> proxy routing."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from src import gateway


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_custom_provider_crud_masks_keys_and_routes_chat(tmp_path: Path, monkeypatch) -> None:
    """Custom providers mask API keys, persist to .env, and route custom:<id>/<model> safely."""
    data_dir = tmp_path / "data"
    env_path = tmp_path / ".env"
    env_path.write_text("GATEWAY_API_KEY=gw-test\n", encoding="utf-8")

    monkeypatch.setattr(gateway.settings, "data_dir", data_dir)
    monkeypatch.setattr(gateway.app.state, "env_path", env_path, raising=False)

    client = TestClient(gateway.app)

    assert client.get("/api/providers").status_code == 401

    created = client.post(
        "/api/providers",
        headers=_auth(),
        json={
            "id": "groq",
            "name": "Groq",
            "base_url": "https://api.groq.com/openai/v1",
            "models": ["llama-3.3-70b-versatile"],
            "api_key": "gsk_super_secret_1234567890",
        },
    )
    assert created.status_code == 200
    assert "gsk_super_secret_1234567890" not in created.text
    prov = created.json()["provider"]
    assert prov["id"] == "groq"
    assert prov["key_set"] is True
    assert prov["key_hint"].endswith("7890")
    assert "ORP_PROVIDER_GROQ_KEY=gsk_super_secret_1234567890" in env_path.read_text()

    seen: dict[str, str] = {}

    def _mock_custom(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("Authorization", "")
        body = json.loads(request.content.decode("utf-8"))
        seen["model"] = body["model"]
        seen["prompt"] = body["messages"][0]["content"]
        return httpx.Response(
            200,
            json={
                "id": "groq-1",
                "model": "llama-3.3-70b-versatile",
                "choices": [{"message": {"role": "assistant", "content": "groq ok"}}],
            },
        )

    monkeypatch.setattr(gateway.app.state, "upstream_transport", httpx.MockTransport(_mock_custom))
    chat_res = client.post(
        "/v1/chat/completions",
        headers=_auth(),
        json={
            "model": "custom:groq/llama-3.3-70b-versatile",
            "messages": [{"role": "user", "content": "hello with sk-or-v1-secret1234567890"}],
        },
    )
    assert chat_res.status_code == 200
    assert seen["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert seen["auth"] == "Bearer gsk_super_secret_1234567890"
    assert seen["model"] == "llama-3.3-70b-versatile"
    assert "sk-or-v1-secret1234567890" not in seen["prompt"]
    assert chat_res.json()["choices"][0]["message"]["content"] == "groq ok"

    deleted = client.delete("/api/providers/groq", headers=_auth())
    assert deleted.status_code == 200
    assert deleted.json()["providers"] == []
