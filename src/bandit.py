"""Lightweight UCB1 contextual-bandit outcome scorer over SQLite telemetry."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

from src import db


def compute_mean_reward(stat: dict[str, float]) -> float:
    """Compute bounded [0.0, 1.0] quality-first reward from request & loop outcomes."""
    pulls = stat.get("pulls", 0.0)
    if pulls <= 0:
        return 0.5
    success_rate = stat.get("successes", 0.0) / pulls
    fallback_rate = stat.get("fallbacks", 0.0) / pulls
    loop_rate = min(1.0, stat.get("loops", 0.0) / pulls)
    cost_penalty = min(0.1, stat.get("avg_cost", 0.0) * 2.0)

    raw = success_rate - (0.25 * fallback_rate) - (0.40 * loop_rate) - cost_penalty
    return round(max(0.0, min(1.0, raw)), 4)


def rank_candidates_ucb1(
    candidates: list[str],
    stats: dict[str, dict[str, float]],
    *,
    exploration_c: float = 0.5,
) -> list[dict[str, Any]]:
    """Rank vetted candidate models using UCB1 over historical SQLite outcomes.

    Never adds external/unvetted models; operates strictly on the provided candidate list.
    """
    if not candidates:
        return []

    total_pulls = sum(int(stats.get(m, {}).get("pulls", 0)) for m in candidates)
    scored: list[dict[str, Any]] = []

    for idx, model in enumerate(candidates):
        st = stats.get(model, {})
        pulls = int(st.get("pulls", 0))
        if pulls == 0:
            # Give unpulled vetted candidates a bounded exploration score
            ucb = 1.0 + (0.01 * (len(candidates) - idx))
            mean_r = 0.5
        else:
            mean_r = compute_mean_reward(st)
            bonus = exploration_c * math.sqrt(math.log(max(total_pulls, 1)) / pulls)
            ucb = round(mean_r + bonus, 4)

        scored.append(
            {
                "model": model,
                "pulls": pulls,
                "mean_reward": mean_r,
                "ucb_score": ucb,
            }
        )

    scored.sort(key=lambda item: item["ucb_score"], reverse=True)
    return scored


def rank_profile_models(
    db_path: Path,
    role: str,
    candidates: list[str],
) -> list[dict[str, Any]]:
    """Load SQLite outcome stats for a role and rank its vetted candidates."""
    stats = db.get_model_outcome_stats(db_path, role)
    return rank_candidates_ucb1(candidates, stats)
