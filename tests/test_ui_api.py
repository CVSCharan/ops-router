"""Hermetic tests for M6 embedded Web UI and telemetry API endpoints."""

from __future__ import annotations

import asyncio

import httpx

from src import db, gateway


def _request(method: str, path: str, **kwargs) -> httpx.Response:
    async def _call() -> httpx.Response:
        transport = httpx.ASGITransport(app=gateway.app)
        async with httpx.AsyncClient(
            transport=transport,
            base_url="http://127.0.0.1:4000",
        ) as client:
            return await asyncio.wait_for(client.request(method, path, **kwargs), timeout=5.0)

    return asyncio.run(_call())


def test_web_ui_serves_html() -> None:
    resp = _request("GET", "/")
    assert resp.status_code == 200
    assert "OPS Router" in resp.text
    assert "127.0.0.1:4000/v1" in resp.text
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert "default-src 'self'" in resp.headers.get("content-security-policy", "")


def test_api_endpoints_require_auth() -> None:
    for endpoint in ("/api/spend", "/api/events", "/api/profiles"):
        resp = _request("GET", endpoint)
        assert resp.status_code == 401


def test_api_spend_events_and_profiles_return_metadata_only() -> None:
    db.record_request(
        gateway.settings.db_path,
        role="router/coding",
        model="anthropic/claude-sonnet-4",
        prompt_tokens=100,
        completion_tokens=25,
        cached_tokens=60,
        cost_usd=0.001,
        session_id="ui-sess",
    )
    db.record_smoke_run(
        gateway.settings.db_path,
        model="anthropic/claude-sonnet-4",
        tool_call_ok=True,
        diff_edit_ok=True,
        json_mode_ok=True,
        reasoning_ok=True,
    )

    headers = {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}

    spend = _request("GET", "/api/spend", headers=headers)
    assert spend.status_code == 200
    assert spend.json()["spent_usd"] == 0.001

    events = _request("GET", "/api/events", headers=headers)
    assert events.status_code == 200
    ev_data = events.json()
    assert len(ev_data["requests"]) == 1
    assert "prompt_body" not in ev_data["requests"][0]
    assert len(ev_data["smoke_runs"]) == 1

    profiles = _request("GET", "/api/profiles", headers=headers)
    assert profiles.status_code == 200
    assert "router/coding" in profiles.json()["profiles"]
