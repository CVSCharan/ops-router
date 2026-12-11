"""Live OpenRouter key billing lookup and one-way Telegram alerting."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

import httpx

from src import db
from src.config import Settings

logger = logging.getLogger("orp-gateway-alerts")


def fetch_openrouter_key_info(
    settings: Settings,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any] | None:
    """Query OpenRouter GET /api/v1/key for live usage, limit, and remaining balance."""
    key = settings.openrouter_api_key
    if not key or key.startswith("sk-or-v1-replace"):
        return None

    url = f"{settings.openrouter_base_url.rstrip('/')}/key"
    try:
        with httpx.Client(timeout=5.0, transport=transport) as client:
            resp = client.get(url, headers={"Authorization": f"Bearer {key}"})
            resp.raise_for_status()
            payload = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Failed to fetch OpenRouter key info: %s", exc)
        return None

    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        return None

    return {
        "label": data.get("label"),
        "usage": data.get("usage"),
        "usage_daily": data.get("usage_daily"),
        "usage_monthly": data.get("usage_monthly"),
        "limit": data.get("limit"),
        "limit_remaining": data.get("limit_remaining"),
        "is_free_tier": data.get("is_free_tier"),
    }


def send_telegram_message(
    settings: Settings,
    text: str,
    *,
    transport: httpx.BaseTransport | None = None,
) -> tuple[bool, str]:
    """Send a one-way Telegram message via Bot API (outbound HTTPS only)."""
    token = settings.telegram_bot_token.strip()
    chat_id = settings.telegram_chat_id.strip()
    if not token or not chat_id:
        return False, "Telegram not configured (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID empty)"

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        with httpx.Client(timeout=5.0, transport=transport) as client:
            resp = client.post(url, json={"chat_id": chat_id, "text": text})
            resp.raise_for_status()
        return True, "Sent"
    except httpx.HTTPError as exc:
        logger.warning("Telegram alert failed: %s", exc)
        return False, str(exc)


async def send_telegram_alert_once(
    settings: Settings,
    *,
    alert_key: str,
    text: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> bool:
    """Send a deduplicated async Telegram alert if configured and not yet sent."""
    token = settings.telegram_bot_token.strip()
    chat_id = settings.telegram_chat_id.strip()
    if not token or not chat_id:
        return False

    if not db.record_alert_once(settings.db_path, alert_key, text):
        return False

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=5.0, transport=transport) as client:
            resp = await client.post(url, json={"chat_id": chat_id, "text": text})
            resp.raise_for_status()
        return True
    except httpx.HTTPError as exc:
        logger.warning("Async Telegram alert failed: %s", exc)
        return False


def build_daily_digest(settings: Settings, date_str: str | None = None) -> str:
    """Build a concise daily FinOps & reliability digest string."""
    target_day = date_str or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    daily = db.get_daily_analytics(settings.db_path, days=30)
    day_row = next((d for d in daily if d["date"] == target_day), None)
    month_spent = db.get_month_spend(
        settings.db_path,
        month=target_day[:7],
        soft_alert_usd=settings.soft_alert_usd,
        hard_cap_usd=settings.monthly_cap_usd,
    )
    remaining = max(0.0, round(settings.monthly_cap_usd - month_spent, 4))

    if day_row is None:
        return (
            f"ORP Gateway Daily Digest ({target_day}): 0 requests, $0.0000 today | "
            f"Month: ${month_spent:.4f} / ${settings.monthly_cap_usd:.2f} "
            f"(${remaining:.2f} remaining)"
        )

    return (
        f"ORP Gateway Daily Digest ({target_day}): "
        f"{day_row['requests']} reqs, ${day_row['cost_usd']:.4f} today, "
        f"{day_row['cache_hit_pct']}% cached, {day_row['loops']} loops | "
        f"Month: ${month_spent:.4f} / ${settings.monthly_cap_usd:.2f} "
        f"(${remaining:.2f} remaining)"
    )
