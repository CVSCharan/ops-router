"""Hermetic tests for FinOps request ledger (export/delete/retention) and bounded multi-chat."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from src import db, gateway


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_ledger_query_export_and_delete_preserves_budget(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """Ledger supports filtering, CSV/JSON export, and row deletion."""
    db_path = tmp_path / "gateway.db"
    monkeypatch.setattr(gateway.settings, "db_path", db_path)

    db.record_request(
        db_path,
        role="router/coding",
        model="anthropic/claude-sonnet-4",
        prompt_tokens=100,
        completion_tokens=50,
        cached_tokens=40,
        cost_usd=0.0125,
        generation_id="gen-abc-123",
    )
    db.record_request(
        db_path,
        role="router/fast",
        model="openrouter/free",
        prompt_tokens=20,
        completion_tokens=10,
        cost_usd=0.0,
        generation_id="gen-free-999",
    )

    client = TestClient(gateway.app)

    res = client.get("/api/ledger?days=60", headers=_auth())
    assert res.status_code == 200
    body = res.json()
    assert body["total"] == 2
    assert body["usd_inr_rate"] == gateway.settings.usd_inr_rate
    assert body["items"][0]["generation_id"] == "gen-free-999"

    filtered = client.get("/api/ledger?search=gen-abc-123", headers=_auth())
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1

    csv_res = client.get("/api/ledger/export?format=csv&days=60", headers=_auth())
    assert csv_res.status_code == 200
    assert "gen-abc-123" in csv_res.text
    assert "text/csv" in csv_res.headers["content-type"]

    json_res = client.get("/api/ledger/export?format=json&days=60", headers=_auth())
    assert json_res.status_code == 200
    assert len(json_res.json()["items"]) == 2

    target_id = body["items"][0]["id"]
    del_res = client.request("DELETE", "/api/ledger", headers=_auth(), json={"ids": [target_id]})
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] == 1

    # Budget state remains intact after ledger row deletion
    assert db.get_month_spend(db_path) == 0.0125


def test_bounded_multi_chat_persistence_export_and_delete(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """Multi-chat enforces max_chat_sessions cap and supports Markdown/JSON export & delete."""
    db_path = tmp_path / "gateway.db"
    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "max_chat_sessions", 2)

    client = TestClient(gateway.app)

    for idx in range(3):
        r = client.post(
            f"/api/chats/s-{idx}/messages",
            headers=_auth(),
            json={
                "role": "user",
                "content": f"Hello {idx}",
                "model": "router/auto",
            },
        )
        assert r.status_code == 200

    listed = client.get("/api/chats", headers=_auth())
    assert listed.status_code == 200
    chats = listed.json()["chats"]
    assert len(chats) == 2
    assert {c["id"] for c in chats} == {"s-1", "s-2"}

    detail = client.get("/api/chats/s-2", headers=_auth())
    assert detail.status_code == 200
    assert detail.json()["messages"][0]["content"] == "Hello 2"

    md_export = client.get("/api/chats/s-2/export?format=md", headers=_auth())
    assert md_export.status_code == 200
    assert "Hello 2" in md_export.text

    deleted = client.delete("/api/chats/s-2", headers=_auth())
    assert deleted.status_code == 200
    assert client.get("/api/chats/s-2", headers=_auth()).status_code == 404


def test_ledger_pagination_and_finops_insights(tmp_path: Path, monkeypatch) -> None:
    """Ledger supports limit/offset paging and /api/analytics/insights computes reliability."""
    db_path = tmp_path / "gateway.db"
    monkeypatch.setattr(gateway.settings, "db_path", db_path)

    for idx in range(5):
        db.record_request(
            db_path,
            role="router/coding",
            model="anthropic/claude-sonnet-4",
            prompt_tokens=35000 if idx == 0 else 100,
            completion_tokens=50,
            cost_usd=0.01,
            latency_ms=100 * (idx + 1),
            status=500 if idx == 4 else 200,
            fallback_used=(idx == 3),
            session_id="sess-alpha",
            mode="web-chat",
        )

    client = TestClient(gateway.app)
    p1 = client.get("/api/ledger?limit=2&offset=0", headers=_auth())
    p2 = client.get("/api/ledger?limit=2&offset=2", headers=_auth())
    assert p1.status_code == 200 and p2.status_code == 200
    assert p1.json()["total"] == 5
    assert len(p1.json()["items"]) == 2
    assert len(p2.json()["items"]) == 2
    assert p1.json()["items"][0]["id"] != p2.json()["items"][0]["id"]

    ins = client.get("/api/analytics/insights?days=30", headers=_auth())
    assert ins.status_code == 200
    body = ins.json()
    assert body["burn_rate"]["high_context_count"] == 1
    assert body["burn_rate"]["active_days"] == 1
    assert body["by_mode"][0]["mode"] == "web-chat"
    assert body["top_sessions"][0]["session_id"] == "sess-alpha"
    rel = body["model_reliability"][0]
    assert rel["requests"] == 5
    assert rel["error_rate_pct"] == 20.0
    assert rel["fallback_rate_pct"] == 20.0
