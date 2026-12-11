"""Unit tests for embedded SQLite (WAL) FinOps telemetry and budget state."""

from __future__ import annotations

from pathlib import Path

from src import db


def test_init_db_enables_wal_and_creates_all_tables(tmp_path: Path) -> None:
    db_file = tmp_path / "gateway.db"
    db.init_db(db_file)

    with db.get_connection(db_file) as conn:
        mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
        assert str(mode).lower() == "wal"

        tables = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        assert {
            "requests",
            "loop_events",
            "budget_state",
            "catalog_snapshots",
            "profile_history",
            "smoke_runs",
        }.issubset(tables)


def test_record_request_tracks_cached_tokens_tags_and_budget(tmp_path: Path) -> None:
    db_file = tmp_path / "gateway.db"
    db.record_request(
        db_file,
        role="router/coding",
        model="anthropic/claude-sonnet-4",
        provider="anthropic",
        prompt_tokens=1000,
        completion_tokens=200,
        cached_tokens=800,
        cost_usd=0.0125,
        latency_ms=420,
        status=200,
        fallback_used=False,
        session_id="sess-1",
        task_id="task-9",
        repo="orp-gateway",
        mode="act",
    )

    assert db.get_month_spend(db_file) == 0.0125
    summary = db.get_spend_summary(db_file)
    assert summary["total_requests"] == 1
    assert summary["total_prompt_tokens"] == 1000
    assert summary["total_cached_tokens"] == 800
    assert summary["by_role"][0]["role"] == "router/coding"

    with db.get_connection(db_file) as conn:
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(requests)").fetchall()}
        assert "prompt_body" not in cols
        assert "response_body" not in cols
        row = conn.execute("SELECT * FROM requests").fetchone()
        assert row["session_id"] == "sess-1"
        assert row["repo"] == "orp-gateway"
        assert row["mode"] == "act"
