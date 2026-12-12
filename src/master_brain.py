"""Master Brain model intelligence: categorized catalog, USD/INR pricing, and Top-5 ranking."""

from __future__ import annotations

import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from src import bandit, db
from src.config import Settings

CATEGORIES = ("code", "chat", "image", "audio", "video", "free")

# Curated benchmark/paper capability priors [0.0, 1.0] (specific variants before broad prefixes).
_PAPER_PRIORS: tuple[tuple[str, float], ...] = (
    ("gpt-5-nano", 0.72),
    ("gpt-5-mini", 0.80),
    ("flash-lite", 0.74),
    ("anthropic/claude-opus-4", 0.96),
    ("anthropic/claude-sonnet-4", 0.95),
    ("openai/o3", 0.95),
    ("openai/gpt-5", 0.94),
    ("google/gemini-2.5-pro", 0.93),
    ("google/gemini-2.5-flash", 0.84),
    ("deepseek/deepseek-r1", 0.91),
    ("deepseek/deepseek-chat", 0.87),
    ("qwen/qwen-2.5-coder", 0.86),
    ("qwen/qwen3", 0.88),
    ("meta-llama/llama-4", 0.86),
    ("meta-llama/llama-3.3", 0.82),
    ("mistralai/", 0.78),
    ("google/gemma", 0.76),
)


def _price_per_million(raw_price: Any) -> float:
    try:
        return round(max(0.0, float(raw_price or 0.0)) * 1_000_000.0, 4)
    except (TypeError, ValueError):
        return 0.0


def _paper_prior(model_id: str) -> float:
    lowered = model_id.lower()
    for prefix, score in _PAPER_PRIORS:
        if prefix in lowered:
            return score
    return 0.65


def _infer_categories_and_level(raw: dict[str, Any]) -> tuple[list[str], str]:
    mid = str(raw.get("id", "")).lower()
    arch = raw.get("architecture") if isinstance(raw.get("architecture"), dict) else {}
    out_mods = [str(m).lower() for m in (arch.get("output_modalities") or [])]
    params = {str(p).lower() for p in (raw.get("supported_parameters") or [])}

    prompt_pm = _price_per_million((raw.get("pricing") or {}).get("prompt"))
    comp_pm = _price_per_million((raw.get("pricing") or {}).get("completion"))
    is_free = prompt_pm == 0.0 and comp_pm == 0.0 and (":free" in mid or mid == "openrouter/free")

    cats: list[str] = []
    if is_free:
        cats.append("free")

    # Classify generation categories by output_modalities so text LLMs with vision input
    # don't crowd out actual image/audio/video generation models.
    if "video" in out_mods:
        cats.append("video")
    if "image" in out_mods:
        cats.append("image")
    if "audio" in out_mods:
        cats.append("audio")

    if "tools" in params or any(k in mid for k in ("coder", "code", "sonnet", "gpt-5", "r1", "o3")):
        cats.append("code")
    if "text" in out_mods or not out_mods:
        cats.append("chat")

    # Determine coding/reasoning level
    if "reasoning" in params or any(k in mid for k in ("opus", "o3", "r1", "thinking")):
        level = "reasoning"
    elif int(raw.get("context_length") or 0) >= 128000 and "tools" in params:
        level = "architect"
    elif "tools" in params:
        level = "standard"
    else:
        level = "fast"

    return cats, level


def score_model(
    raw: dict[str, Any],
    *,
    local_stats: dict[str, dict[str, float]],
    smoke_passed: set[str],
    usd_inr_rate: float = 84.5,
) -> dict[str, Any]:
    """Compute Master Brain weighted score [0, 100] and USD/INR pricing."""
    mid = str(raw.get("id", ""))
    pricing = raw.get("pricing") if isinstance(raw.get("pricing"), dict) else {}
    prompt_usd_1m = _price_per_million(pricing.get("prompt"))
    completion_usd_1m = _price_per_million(pricing.get("completion"))
    cache_read_usd_1m = _price_per_million(pricing.get("input_cache_read"))
    context_len = int(raw.get("context_length") or 0)
    params = [str(p) for p in (raw.get("supported_parameters") or [])]
    arch = raw.get("architecture") if isinstance(raw.get("architecture"), dict) else {}
    top_provider = raw.get("top_provider") if isinstance(raw.get("top_provider"), dict) else {}
    in_mods = [str(m).lower() for m in (arch.get("input_modalities") or ["text"])]
    out_mods = [str(m).lower() for m in (arch.get("output_modalities") or ["text"])]

    cats, level = _infer_categories_and_level(raw)

    paper = _paper_prior(mid)
    stat = local_stats.get(mid)
    if stat and stat.get("pulls", 0.0) > 0:
        local_rel = bandit.compute_mean_reward(stat)
    elif mid in smoke_passed:
        local_rel = 0.85
    else:
        local_rel = 0.60

    cap = 0.50
    if "tools" in params:
        cap += 0.25
    if "structured_outputs" in params or "response_format" in params:
        cap += 0.10
    if context_len >= 128000:
        cap += 0.15
    cap = min(1.0, cap)

    blended_1m = prompt_usd_1m + completion_usd_1m
    cost_eff = (
        1.0 if blended_1m == 0.0 else max(0.1, 1.0 - min(0.9, math.log10(1.0 + blended_1m) / 2.2))
    )

    total_score = round((0.35 * paper + 0.35 * local_rel + 0.15 * cap + 0.15 * cost_eff) * 100.0, 2)

    return {
        "id": mid,
        "name": str(raw.get("name") or mid),
        "description": str(raw.get("description") or "").strip(),
        "created": int(raw.get("created") or 0) or None,
        "categories": cats,
        "level": level,
        "context_length": context_len,
        "max_completion_tokens": int(top_provider.get("max_completion_tokens") or 0) or None,
        "is_moderated": bool(top_provider.get("is_moderated", False)),
        "tokenizer": str(arch.get("tokenizer") or "").strip() or None,
        "input_modalities": in_mods,
        "output_modalities": out_mods,
        "supported_parameters": params,
        "prompt_usd_1m": prompt_usd_1m,
        "completion_usd_1m": completion_usd_1m,
        "cache_read_usd_1m": cache_read_usd_1m,
        "prompt_inr_1m": round(prompt_usd_1m * usd_inr_rate, 2),
        "completion_inr_1m": round(completion_usd_1m * usd_inr_rate, 2),
        "cache_read_inr_1m": round(cache_read_usd_1m * usd_inr_rate, 2),
        "is_free": "free" in cats,
        "master_score": total_score,
        "breakdown": {
            "paper_prior": round(paper * 100, 1),
            "local_reliability": round(local_rel * 100, 1),
            "capability": round(cap * 100, 1),
            "cost_efficiency": round(cost_eff * 100, 1),
        },
        "local_telemetry": {
            "pulls": int(stat.get("pulls", 0)) if stat else 0,
            "successes": int(stat.get("successes", 0)) if stat else 0,
            "fallbacks": int(stat.get("fallbacks", 0)) if stat else 0,
            "loops": int(stat.get("loops", 0)) if stat else 0,
            "smoke_passed": mid in smoke_passed,
        },
    }


def _cache_path(settings: Settings) -> Path:
    return settings.data_dir / "master_brain_cache.json"


def _load_local_stats(db_path: Path) -> tuple[dict[str, dict[str, float]], set[str]]:
    db.init_db(db_path)
    merged: dict[str, dict[str, float]] = {}
    for role in ("router/coding", "router/plan", "router/reasoning", "router/fast", "router/free"):
        for model, st in db.get_model_outcome_stats(db_path, role).items():
            cur = merged.setdefault(
                model,
                {"pulls": 0.0, "successes": 0.0, "fallbacks": 0.0, "loops": 0.0, "avg_cost": 0.0},
            )
            cur["pulls"] += st["pulls"]
            cur["successes"] += st["successes"]
            cur["fallbacks"] += st["fallbacks"]
            cur["loops"] += st["loops"]
    with db.get_connection(db_path) as conn:
        smoke_rows = conn.execute(
            "SELECT DISTINCT model FROM smoke_runs WHERE passed = 1"
        ).fetchall()
    return merged, {str(r["model"]) for r in smoke_rows}


def refresh_master_brain(
    settings: Settings,
    *,
    transport: httpx.BaseTransport | None = None,
    top_n: int = 5,
) -> dict[str, Any]:
    """Fetch live OpenRouter catalog, score models, and persist Top-N per category."""
    url = f"{settings.openrouter_base_url.rstrip('/')}/models?output_modalities=all"
    with httpx.Client(timeout=15.0, transport=transport) as client:
        resp = client.get(url)
        resp.raise_for_status()
        payload = resp.json()

    raw_models = payload.get("data") or []
    local_stats, smoke_passed = _load_local_stats(settings.db_path)
    scored = [
        score_model(
            m,
            local_stats=local_stats,
            smoke_passed=smoke_passed,
            usd_inr_rate=settings.usd_inr_rate,
        )
        for m in raw_models
        if isinstance(m, dict) and m.get("id") and not str(m["id"]).lower().endswith(":batch")
    ]

    by_category: dict[str, dict[str, Any]] = {}
    for cat in CATEGORIES:
        matches = sorted(
            [m for m in scored if cat in m["categories"]],
            key=lambda item: item["master_score"],
            reverse=True,
        )
        by_category[cat] = {
            "available_count": len(matches),
            "top": matches[:top_n],
            "catalog": matches,
        }

    result = {
        "refreshed_at": datetime.now(timezone.utc).isoformat(),
        "total_models": len(scored),
        "usd_inr_rate": settings.usd_inr_rate,
        "weights": {
            "paper_prior": 0.35,
            "local_reliability": 0.35,
            "capability": 0.15,
            "cost_efficiency": 0.15,
        },
        "categories": by_category,
    }
    cache = _cache_path(settings)
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


def get_master_brain_snapshot(settings: Settings) -> dict[str, Any]:
    """Return cached Master Brain snapshot, or empty structure if not yet refreshed."""
    cache = _cache_path(settings)
    if cache.exists():
        try:
            return json.loads(cache.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            pass
    return {
        "refreshed_at": None,
        "total_models": 0,
        "usd_inr_rate": settings.usd_inr_rate,
        "weights": {
            "paper_prior": 0.35,
            "local_reliability": 0.35,
            "capability": 0.15,
            "cost_efficiency": 0.15,
        },
        "categories": {cat: {"available_count": 0, "top": [], "catalog": []} for cat in CATEGORIES},
    }


_ENDPOINTS_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_ENDPOINTS_TTL_SECONDS = 300.0


def _to_1m_usd(raw_price: Any) -> float:
    try:
        return round(float(raw_price or 0.0) * 1_000_000, 4)
    except (TypeError, ValueError):
        return 0.0


def fetch_model_endpoints(
    settings: Settings,
    model_id: str,
    *,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Fetch live OpenRouter provider endpoints, quantization, and status for a model."""
    clean_id = model_id.strip()
    if "/" not in clean_id:
        return {"model": clean_id, "endpoints": []}

    base_slug = clean_id.split(":", 1)[0]
    cache_key = f"{base_slug}:{settings.usd_inr_rate}"
    now = time.monotonic()
    cached = _ENDPOINTS_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _ENDPOINTS_TTL_SECONDS and transport is None:
        return cached[1]

    url = f"{settings.openrouter_base_url.rstrip('/')}/models/{base_slug}/endpoints"
    try:
        with httpx.Client(timeout=8.0, transport=transport) as client:
            resp = client.get(url)
        if resp.status_code != 200:
            return {"model": clean_id, "endpoints": [], "status": resp.status_code}
        payload = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        return {"model": clean_id, "endpoints": [], "error": str(exc)}

    raw_endpoints = (payload.get("data") or {}).get("endpoints") or []
    rate = settings.usd_inr_rate
    items: list[dict[str, Any]] = []
    for ep in raw_endpoints:
        if not isinstance(ep, dict):
            continue
        pricing = ep.get("pricing") or {}
        p_usd = _to_1m_usd(pricing.get("prompt"))
        c_usd = _to_1m_usd(pricing.get("completion"))
        items.append(
            {
                "provider_name": str(ep.get("provider_name") or ep.get("name") or "Unknown"),
                "name": str(ep.get("name") or ""),
                "quantization": str(ep.get("quantization") or "—"),
                "status": ep.get("status"),
                "context_length": int(ep.get("context_length") or 0),
                "max_completion_tokens": ep.get("max_completion_tokens"),
                "uptime_last_30m": ep.get("uptime_last_30m"),
                "latency_last_30m": ep.get("latency_last_30m"),
                "throughput_last_30m": ep.get("throughput_last_30m"),
                "prompt_usd_1m": p_usd,
                "completion_usd_1m": c_usd,
                "prompt_inr_1m": round(p_usd * rate, 2),
                "completion_inr_1m": round(c_usd * rate, 2),
            }
        )

    result = {"model": clean_id, "endpoints": items}
    if transport is None:
        _ENDPOINTS_CACHE[cache_key] = (now, result)
    return result
