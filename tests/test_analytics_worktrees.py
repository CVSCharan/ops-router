"""Hermetic tests for M8: daily FinOps analytics, digest, and ParaDev worktrees."""

from __future__ import annotations

import subprocess
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from src import alerts, cli, db, gateway, worktrees
from src.config import Settings


def _make_settings(tmp_path: Path) -> Settings:
    """Create isolated test settings backed by a temporary SQLite database."""
    return Settings(
        openrouter_api_key="sk-or-v1-test-key",
        gateway_api_key="test-gateway-key",
        telegram_bot_token="123456:ABC-TEST",
        telegram_chat_id="999999",
        data_dir=tmp_path / "data",
        log_dir=tmp_path / "logs",
        db_path=tmp_path / "data" / "orp_gateway.db",
        monthly_cap_usd=15.0,
        soft_alert_usd=10.0,
    )


def _seed_requests(settings: Settings) -> None:
    """Insert sample metadata rows for today's UTC date."""
    db.record_request(
        settings.db_path,
        session_id="feat-auth",
        task_id="feat-auth",
        role="router/coding",
        model="anthropic/claude-sonnet-4",
        provider="openrouter",
        prompt_tokens=1000,
        completion_tokens=200,
        cached_tokens=400,
        cost_usd=0.015,
        latency_ms=420,
        status=200,
        fallback_used=False,
    )
    db.record_request(
        settings.db_path,
        session_id="feat-auth",
        task_id="feat-auth",
        role="router/fast",
        model="google/gemini-2.5-flash",
        provider="openrouter",
        prompt_tokens=500,
        completion_tokens=100,
        cached_tokens=0,
        cost_usd=0.005,
        latency_ms=150,
        status=200,
        fallback_used=True,
    )
    db.record_loop_event(
        settings.db_path,
        session_id="feat-auth",
        repeat_hash="abc123",
        action="halted",
        role="router/coding",
    )


def test_daily_analytics_and_digest(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Daily analytics rollup and digest summarize spend, cache share, and loops."""
    settings = _make_settings(tmp_path)
    _seed_requests(settings)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    rows = db.get_daily_analytics(settings.db_path, days=14)
    assert len(rows) == 1
    assert rows[0]["date"] == today
    assert rows[0]["requests"] == 2
    assert rows[0]["cost_usd"] == pytest.approx(0.02)
    assert rows[0]["cached_tokens"] == 400
    assert rows[0]["fallbacks"] == 1
    assert rows[0]["loops"] == 1

    digest = alerts.build_daily_digest(settings, date_str=today)
    assert today in digest
    assert "2 reqs" in digest
    assert "$0.0200 today" in digest

    monkeypatch.setattr(cli, "BASE_DIR", tmp_path)
    monkeypatch.setattr(cli, "Settings", lambda **_kw: settings)
    rc = cli.main(["digest", "--date", today])
    assert rc == 0


def test_gateway_daily_analytics_and_digest_endpoints(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """GET /api/analytics/daily and POST /api/actions/daily-digest require auth."""
    settings = _make_settings(tmp_path)
    _seed_requests(settings)
    monkeypatch.setattr(gateway, "settings", settings)

    captured: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(str(request.url))
        return httpx.Response(200, json={"ok": True})

    gateway.app.state.sync_transport = httpx.MockTransport(handler)
    client = TestClient(gateway.app)

    assert client.get("/api/analytics/daily").status_code == 401
    headers = {"Authorization": f"Bearer {settings.gateway_api_key}"}

    resp = client.get("/api/analytics/daily?days=7", headers=headers)
    assert resp.status_code == 200
    days = resp.json()["days"]
    assert len(days) == 1
    assert days[0]["requests"] == 2

    dig = client.post("/api/actions/daily-digest", headers=headers)
    assert dig.status_code == 200
    assert dig.json()["ok"] is True
    assert len(captured) == 1


def test_worktrees_orchestrator_and_api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Worktree orchestrator validates slugs, runs test-gated merges, and exposes API."""
    settings = _make_settings(tmp_path)
    _seed_requests(settings)
    monkeypatch.setattr(gateway, "settings", settings)
    monkeypatch.setattr(gateway, "BASE_DIR", tmp_path)

    with pytest.raises(ValueError):
        worktrees.validate_task_name("../bad")

    wt_dir = tmp_path / ".worktrees" / "feat-auth"
    calls: list[tuple[list[str], Path]] = []
    merge_should_fail_tests = False

    def fake_runner(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        calls.append((cmd, cwd))
        if cmd[:3] == ["git", "worktree", "add"]:
            wt_dir.mkdir(parents=True, exist_ok=True)
            return subprocess.CompletedProcess(cmd, 0, "Preparing worktree", "")
        if cmd[:3] == ["git", "worktree", "list"]:
            out = (
                f"worktree {tmp_path}\nbranch refs/heads/main\n\n"
                f"worktree {wt_dir}\nbranch refs/heads/agent/feat-auth\n\n"
            )
            return subprocess.CompletedProcess(cmd, 0, out, "")
        if cmd[:3] == ["git", "status", "--porcelain"]:
            return subprocess.CompletedProcess(cmd, 0, "", "")
        if cmd[:3] == ["git", "diff", "--stat"]:
            return subprocess.CompletedProcess(cmd, 0, " src/auth.py | 12 ++++++++++++", "")
        if cmd[:2] == ["git", "diff"]:
            return subprocess.CompletedProcess(cmd, 0, "+def login(): pass", "")
        if "pytest" in cmd:
            return (
                subprocess.CompletedProcess(cmd, 1, "", "1 failed")
                if merge_should_fail_tests
                else subprocess.CompletedProcess(cmd, 0, "47 passed", "")
            )
        if cmd[:2] == ["git", "merge"]:
            return subprocess.CompletedProcess(cmd, 0, "Fast-forward", "")
        if cmd[:3] == ["git", "worktree", "remove"]:
            return subprocess.CompletedProcess(cmd, 0, "", "")
        if cmd[:3] == ["git", "branch", "-D"]:
            return subprocess.CompletedProcess(cmd, 0, "", "")
        return subprocess.CompletedProcess(cmd, 0, "", "")

    created = worktrees.create_worktree("feat-auth", repo_root=tmp_path, runner=fake_runner)
    assert created["branch"] == "agent/feat-auth"

    listed = worktrees.list_worktrees(
        repo_root=tmp_path, db_path=settings.db_path, runner=fake_runner
    )
    assert len(listed) == 1
    assert listed[0]["task"] == "feat-auth"
    assert listed[0]["requests"] == 2
    assert listed[0]["cost_usd"] == pytest.approx(0.02)

    merge_should_fail_tests = True
    ok_fail, msg_fail = worktrees.merge_worktree(
        "feat-auth", repo_root=tmp_path, runner=fake_runner
    )
    assert not ok_fail
    assert "Tests failed" in msg_fail

    merge_should_fail_tests = False
    ok_pass, msg_pass = worktrees.merge_worktree(
        "feat-auth", repo_root=tmp_path, runner=fake_runner
    )
    assert ok_pass
    assert "agent/feat-auth" in msg_pass

    gateway.app.state.worktree_runner = fake_runner
    try:
        client = TestClient(gateway.app)
        headers = {"Authorization": f"Bearer {settings.gateway_api_key}"}

        assert client.get("/api/worktrees").status_code == 401
        r_list = client.get("/api/worktrees", headers=headers)
        assert r_list.status_code == 200
        assert len(r_list.json()["worktrees"]) == 1

        r_diff = client.get("/api/worktrees/feat-auth/diff", headers=headers)
        assert r_diff.status_code == 200
        assert "src/auth.py" in r_diff.json()["diff_stat"]

        r_bad = client.post("/api/worktrees", headers=headers, json={"task": "bad/name"})
        assert r_bad.status_code == 400

        r_del = client.delete("/api/worktrees/feat-auth", headers=headers)
        assert r_del.status_code == 200
        assert r_del.json()["ok"] is True
    finally:
        gateway.app.state.worktree_runner = None


def test_finops_insights_by_workspace(tmp_path: Path) -> None:
    settings = _make_settings(tmp_path)
    db.init_db(settings.db_path)
    db.record_request(
        settings.db_path,
        session_id="ws-1",
        repo="payments-api",
        role="router/coding",
        model="anthropic/claude-sonnet-4",
        provider="openrouter",
        prompt_tokens=500,
        completion_tokens=100,
        cached_tokens=0,
        cost_usd=0.02,
        latency_ms=300,
        status=200,
        fallback_used=False,
    )
    db.record_request(
        settings.db_path,
        session_id="ws-2",
        repo=None,
        role="router/fast",
        model="google/gemini-2.5-flash",
        provider="openrouter",
        prompt_tokens=200,
        completion_tokens=50,
        cached_tokens=0,
        cost_usd=0.001,
        latency_ms=150,
        status=200,
        fallback_used=False,
    )
    insights = db.get_finops_insights(settings.db_path, hard_cap_usd=15.0)
    by_ws = {row["workspace"]: row for row in insights["by_workspace"]}
    assert by_ws["payments-api"]["requests"] == 1
    assert by_ws["payments-api"]["cost_usd"] == pytest.approx(0.02)
    assert by_ws["General Chat / Unscoped"]["requests"] == 1
