"""Hermetic tests for Hermes Agent status detection and SSE bridge routes."""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path

from fastapi.testclient import TestClient

from src import gateway, hermes_bridge


def _auth_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_hermes_status_missing_vs_installed(monkeypatch) -> None:
    hermes_bridge._VERSION_CACHE.clear()
    monkeypatch.setattr(hermes_bridge, "find_hermes_binary", lambda: None)

    client = TestClient(gateway.app)
    res = client.get("/api/hermes/status", headers=_auth_headers())
    assert res.status_code == 200
    assert res.json() == {
        "installed": False,
        "connected": False,
        "binary_path": None,
        "version": None,
    }

    monkeypatch.setattr(hermes_bridge, "find_hermes_binary", lambda: "/usr/local/bin/hermes")
    monkeypatch.setattr(
        hermes_bridge,
        "_read_hermes_version",
        lambda _p: "Hermes Agent v0.21.0",
    )
    res2 = client.get("/api/hermes/status", headers=_auth_headers())
    assert res2.status_code == 200
    assert res2.json() == {
        "installed": True,
        "connected": True,
        "binary_path": "/usr/local/bin/hermes",
        "version": "Hermes Agent v0.21.0",
    }


def test_hermes_env_strips_openrouter_key(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-secret-should-not-leak")
    env = hermes_bridge.build_hermes_env(gateway.settings, task_id="feat-x")
    assert "OPENROUTER_API_KEY" not in env
    assert env["OPENAI_API_KEY"] == gateway.settings.gateway_api_key
    assert (
        env["OPENAI_BASE_URL"]
        == f"http://{gateway.settings.gateway_host}:{gateway.settings.gateway_port}/v1"
    )
    assert env["X_ORP_TASK_ID"] == "feat-x"


def test_hermes_run_unavailable_and_mocked_sse(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(hermes_bridge, "find_hermes_binary", lambda: None)
    client = TestClient(gateway.app)

    res_missing = client.post(
        "/api/hermes/run",
        headers=_auth_headers(),
        json={"prompt": "fix tests", "model": "router/coding"},
    )
    assert res_missing.status_code == 503

    monkeypatch.setattr(hermes_bridge, "find_hermes_binary", lambda: "/usr/local/bin/hermes")
    monkeypatch.setattr(hermes_bridge, "resolve_hermes_cwd", lambda *_a, **_kw: tmp_path)

    async def _fake_stream(**kwargs) -> AsyncIterator[bytes]:
        assert kwargs["model"] == "router/coding"
        assert kwargs["cwd"] == tmp_path
        yield b'data: {"choices": [{"delta": {"content": "Running step 1\\n"}}]}\n\n'
        yield b"data: [DONE]\n\n"
        if kwargs.get("on_complete"):
            kwargs["on_complete"]("Running step 1\n")

    monkeypatch.setattr(hermes_bridge, "stream_hermes_sse", _fake_stream)

    res_ok = client.post(
        "/api/hermes/run",
        headers=_auth_headers(),
        json={"prompt": "audit auth", "model": "router/coding", "session_id": "hermes-1"},
    )
    assert res_ok.status_code == 200
    assert "Running step 1" in res_ok.text
    assert "[DONE]" in res_ok.text
