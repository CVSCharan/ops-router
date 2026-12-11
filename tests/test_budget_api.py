"""Tests for live monthly budget cap adjustment API and CLI."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from src import cli, db, gateway


def _auth_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_budget_api_update_preserves_spend_and_warns_on_or_limit(
    tmp_path: Path, monkeypatch
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "OPENROUTER_API_KEY=sk-or-v1-test\nSOFT_ALERT_USD=10.00\nMONTHLY_CAP_USD=15.00\n",
        encoding="utf-8",
    )
    db_path = tmp_path / "gateway.db"
    db.init_db(db_path)
    db.record_request(
        db_path,
        role="router/coding",
        model="anthropic/claude-sonnet-4",
        cost_usd=2.5,
    )

    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "soft_alert_usd", 10.0)
    monkeypatch.setattr(gateway.settings, "monthly_cap_usd", 15.0)
    monkeypatch.setattr(gateway.app.state, "env_path", env_file, raising=False)
    monkeypatch.setattr(
        gateway.app.state,
        "sync_transport",
        httpx.MockTransport(
            lambda req: httpx.Response(
                200,
                content=json.dumps(
                    {"data": {"usage": 2.5, "limit": 15.0, "limit_remaining": 12.5}}
                ),
            )
        ),
        raising=False,
    )

    client = TestClient(gateway.app)

    # 1. Invalid cap (soft > hard)
    r_bad = client.put(
        "/api/budget",
        headers=_auth_headers(),
        json={"soft_alert_usd": 40, "hard_cap_usd": 30},
    )
    assert r_bad.status_code == 400

    # 2. Valid update higher than OpenRouter key limit -> succeeds with warning & preserves spend
    r_ok = client.put(
        "/api/budget",
        headers=_auth_headers(),
        json={"soft_alert_usd": 24, "hard_cap_usd": 30, "check_openrouter": True},
    )
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["soft_alert_usd"] == 24.0
    assert body["hard_cap_usd"] == 30.0
    assert body["spent_usd"] == 2.5
    assert body["warning"] is not None
    assert "MONTHLY_CAP_USD=30.00" in env_file.read_text(encoding="utf-8")

    # 3. GET /api/budget reflects updated caps
    r_get = client.get("/api/budget", headers=_auth_headers())
    assert r_get.status_code == 200
    assert r_get.json()["hard_cap_usd"] == 30.0
    assert r_get.json()["spent_usd"] == 2.5


def test_cli_budget_command(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text("OPENROUTER_API_KEY=sk-or-v1-test\n", encoding="utf-8")
    rc = cli.cmd_budget(soft=18.0, cap=25.0, repo_root=tmp_path)
    assert rc == 0
    txt = env_file.read_text(encoding="utf-8")
    assert "SOFT_ALERT_USD=18.00" in txt
    assert "MONTHLY_CAP_USD=25.00" in txt
