"""Hermetic tests for GET/PUT /api/settings (masking, validation, .env & budget sync)."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from src import db, gateway


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_settings_auth_and_secret_masking(tmp_path: Path, monkeypatch) -> None:
    """GET /api/settings requires auth and never exposes raw OpenRouter or Telegram secrets."""
    db_path = tmp_path / "gateway.db"
    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "openrouter_api_key", "sk-or-v1-supersecret9876")
    monkeypatch.setattr(gateway.settings, "telegram_bot_token", "123456:ABCDEF_secret_bot_token")
    monkeypatch.setattr(gateway.settings, "telegram_chat_id", "99887766")

    client = TestClient(gateway.app)

    unauth = client.get("/api/settings")
    assert unauth.status_code == 401

    resp = client.get("/api/settings", headers=_auth())
    assert resp.status_code == 200
    data = resp.json()
    raw_text = resp.text

    assert "sk-or-v1-supersecret9876" not in raw_text
    assert "ABCDEF_secret_bot_token" not in raw_text
    assert data["openrouter_key_set"] is True
    assert data["openrouter_key_hint"].endswith("9876")
    assert data["telegram_configured"] is True
    assert data["telegram_chat_id"] == "99887766"


def test_settings_validation_rejects_invalid_values(tmp_path: Path, monkeypatch) -> None:
    """PUT /api/settings rejects out-of-range caps, retention, rate limits, and FX rates."""
    db_path = tmp_path / "gateway.db"
    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.app.state, "env_path", tmp_path / ".env", raising=False)

    client = TestClient(gateway.app)

    bad_payloads = [
        {"usd_inr_rate": 0},
        {"soft_alert_usd": 50.0, "monthly_cap_usd": 20.0},
        {"ledger_retention_days": 0},
        {"max_chat_sessions": 0},
        {"max_messages_per_chat": 5},
        {"rate_limit_rpm": -1},
    ]
    for payload in bad_payloads:
        res = client.put("/api/settings", headers=_auth(), json=payload)
        assert res.status_code == 400, f"Expected 400 for {payload}, got {res.status_code}"


def test_settings_update_persists_env_live_and_budget(tmp_path: Path, monkeypatch) -> None:
    """PUT /api/settings updates live settings, .env, and SQLite budget_state."""
    db_path = tmp_path / "gateway.db"
    env_path = tmp_path / ".env"
    env_path.write_text("GATEWAY_API_KEY=gw-test\n", encoding="utf-8")

    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "usd_inr_rate", 84.5)
    monkeypatch.setattr(gateway.settings, "soft_alert_usd", 10.0)
    monkeypatch.setattr(gateway.settings, "monthly_cap_usd", 15.0)
    monkeypatch.setattr(gateway.settings, "ledger_retention_days", 60)
    monkeypatch.setattr(gateway.settings, "max_chat_sessions", 25)
    monkeypatch.setattr(gateway.settings, "max_messages_per_chat", 100)
    monkeypatch.setattr(gateway.settings, "rate_limit_rpm", 60)
    monkeypatch.setattr(gateway.settings, "redact_outbound_secrets", True)
    monkeypatch.setattr(gateway.app.state, "env_path", env_path, raising=False)

    client = TestClient(gateway.app)
    res = client.put(
        "/api/settings",
        headers=_auth(),
        json={
            "usd_inr_rate": 86.0,
            "soft_alert_usd": 12.0,
            "monthly_cap_usd": 25.0,
            "ledger_retention_days": 90,
            "max_chat_sessions": 30,
            "max_messages_per_chat": 150,
            "rate_limit_rpm": 90,
            "redact_outbound_secrets": False,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["usd_inr_rate"] == 86.0
    assert body["soft_alert_usd"] == 12.0
    assert body["monthly_cap_usd"] == 25.0
    assert body["ledger_retention_days"] == 90
    assert body["max_chat_sessions"] == 30
    assert body["max_messages_per_chat"] == 150
    assert body["rate_limit_rpm"] == 90
    assert body["redact_outbound_secrets"] is False

    env_text = env_path.read_text(encoding="utf-8")
    assert "USD_INR_RATE=86.0" in env_text
    assert "MONTHLY_CAP_USD=25.0" in env_text
    assert "RATE_LIMIT_RPM=90" in env_text
    assert "REDACT_OUTBOUND_SECRETS=false" in env_text

    spend_resp = client.get("/api/spend", headers=_auth())
    assert spend_resp.status_code == 200
    spend = spend_resp.json()
    assert spend["soft_alert_usd"] == 12.0
    assert spend["hard_cap_usd"] == 25.0

    with db.get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT soft_alert_usd, hard_cap_usd FROM budget_state WHERE month = ?",
            (db.current_utc_month(),),
        ).fetchone()
    assert row is not None
    assert float(row["soft_alert_usd"]) == 12.0
    assert float(row["hard_cap_usd"]) == 25.0
