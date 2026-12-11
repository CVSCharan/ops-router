"""Hermetic unit tests for OpenRouter /api/v1/key billing sync and Telegram alerts."""

from __future__ import annotations

import asyncio

import httpx
import pytest

from src import alerts, gateway


def _request(method: str, path: str, **kwargs) -> httpx.Response:
    async def _call() -> httpx.Response:
        transport = httpx.ASGITransport(app=gateway.app)
        async with httpx.AsyncClient(
            transport=transport,
            base_url="http://127.0.0.1:4000",
        ) as client:
            return await asyncio.wait_for(client.request(method, path, **kwargs), timeout=5.0)

    return asyncio.run(_call())


def test_api_spend_live_reconciles_openrouter_key_info() -> None:
    gateway.app.state.sync_transport = httpx.MockTransport(
        lambda req: httpx.Response(
            200,
            json={
                "data": {
                    "label": "ops-personal",
                    "usage": 1.25,
                    "usage_monthly": 1.25,
                    "limit": 15.0,
                    "limit_remaining": 13.75,
                    "is_free_tier": False,
                }
            },
        )
    )
    headers = {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}
    resp = _request("GET", "/api/spend?live=true", headers=headers)
    assert resp.status_code == 200
    key_info = resp.json()["openrouter_key"]
    assert key_info["limit"] == 15.0
    assert key_info["limit_remaining"] == 13.75


def test_telegram_alert_deduplicates_per_key(monkeypatch: pytest.MonkeyPatch) -> None:
    sent_texts: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        sent_texts.append(req.content.decode("utf-8"))
        return httpx.Response(200, json={"ok": True})

    monkeypatch.setattr(gateway.settings, "telegram_bot_token", "bot-token-123")
    monkeypatch.setattr(gateway.settings, "telegram_chat_id", "999999")
    transport = httpx.MockTransport(handler)

    first = asyncio.run(
        alerts.send_telegram_alert_once(
            gateway.settings,
            alert_key="soft_alert:2026-12",
            text="Soft alert reached",
            transport=transport,
        )
    )
    second = asyncio.run(
        alerts.send_telegram_alert_once(
            gateway.settings,
            alert_key="soft_alert:2026-12",
            text="Soft alert reached",
            transport=transport,
        )
    )
    assert first is True
    assert second is False
    assert len(sent_texts) == 1


def test_api_test_telegram_endpoint(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(gateway.settings, "telegram_bot_token", "bot-token-123")
    monkeypatch.setattr(gateway.settings, "telegram_chat_id", "999999")
    gateway.app.state.sync_transport = httpx.MockTransport(
        lambda req: httpx.Response(200, json={"ok": True})
    )
    headers = {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}
    resp = _request("POST", "/api/actions/test-telegram", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["ok"] is True
