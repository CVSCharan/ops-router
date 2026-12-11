"""Hermetic unit tests for M7 UCB1 outcome-feedback bandit and /api/bandit."""

from __future__ import annotations

import asyncio
from pathlib import Path

import httpx
import pytest

from src import bandit, cli, db, gateway


def test_ucb1_penalizes_loops_and_prefers_reliable_model() -> None:
    stats = {
        "model-looping": {
            "pulls": 10.0,
            "successes": 10.0,
            "fallbacks": 0.0,
            "loops": 6.0,
            "avg_cost": 0.001,
        },
        "model-clean": {
            "pulls": 10.0,
            "successes": 10.0,
            "fallbacks": 0.0,
            "loops": 0.0,
            "avg_cost": 0.002,
        },
    }
    ranked = bandit.rank_candidates_ucb1(["model-looping", "model-clean"], stats)
    assert ranked[0]["model"] == "model-clean"
    assert ranked[0]["mean_reward"] > ranked[1]["mean_reward"]


def test_ucb1_never_introduces_unlisted_models() -> None:
    stats = {
        "unvetted/cheap": {"pulls": 50.0, "successes": 50.0, "fallbacks": 0.0, "loops": 0.0},
        "vetted/a": {"pulls": 5.0, "successes": 5.0, "fallbacks": 0.0, "loops": 0.0},
    }
    ranked = bandit.rank_candidates_ucb1(["vetted/a"], stats)
    assert [r["model"] for r in ranked] == ["vetted/a"]


def test_api_bandit_requires_auth_and_returns_rankings() -> None:
    async def _call(headers: dict[str, str] | None = None) -> httpx.Response:
        transport = httpx.ASGITransport(app=gateway.app)
        async with httpx.AsyncClient(
            transport=transport,
            base_url="http://127.0.0.1:4000",
        ) as client:
            return await asyncio.wait_for(client.get("/api/bandit", headers=headers), timeout=5.0)

    assert asyncio.run(_call()).status_code == 401

    headers = {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}
    resp = asyncio.run(_call(headers=headers))
    assert resp.status_code == 200
    assert "router/coding" in resp.json()["rankings"]


def test_cli_rank_outputs_scores(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    db_file = tmp_path / "gateway.db"
    db.record_request(
        db_file,
        role="router/coding",
        model="openrouter/auto-code",
        status=200,
        cost_usd=0.001,
    )
    orig_settings = cli.Settings
    monkeypatch.setattr(
        cli,
        "Settings",
        lambda _env_file=None: orig_settings(
            db_path=db_file,
            profiles_path=gateway.settings.profiles_path,
        ),
    )
    rc = cli.cmd_rank(repo_root=tmp_path, role="router/coding")
    assert rc == 0
    out = capsys.readouterr().out
    assert "Role: router/coding" in out
    assert "openrouter/auto-code" in out
