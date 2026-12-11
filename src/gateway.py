"""Local OpenAI-compatible smart-routing gateway backed by OpenRouter."""

from __future__ import annotations

import hmac
import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncIterator

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from src.config import ProfileConfig, Settings, load_profiles

logger = logging.getLogger("ops-router-gateway")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

settings = Settings()
profiles: dict[str, ProfileConfig] = load_profiles(settings.profiles_path)

app = FastAPI(title="ops-router Local AI Gateway", version="0.1.0")
app.state.upstream_transport = None  # Injectable httpx.AsyncBaseTransport for hermetic tests

_REQUIRED_PAYLOAD_KEYS = {"model", "messages", "stream", "stream_options", "max_tokens"}


def _verify_auth(authorization: str | None = Header(default=None)) -> None:
    """Validate local bearer token against GATEWAY_API_KEY."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(token, settings.gateway_api_key):
        raise HTTPException(status_code=401, detail="Invalid gateway API key")


def _current_month_spend_usd(log_path: Path | None = None) -> float:
    """Sum logged USD spend for the current UTC month."""
    target = log_path if log_path is not None else settings.usage_log_path
    if not target.exists():
        return 0.0
    month_prefix = datetime.now(timezone.utc).strftime("%Y-%m")
    total = 0.0
    for line in target.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            continue
        if str(entry.get("timestamp", "")).startswith(month_prefix):
            total += float(entry.get("cost_usd", 0.0) or 0.0)
    return round(total, 6)


def _append_usage_log(record: dict[str, Any], log_path: Path | None = None) -> None:
    """Append a single usage telemetry record as JSONL."""
    target = log_path if log_path is not None else settings.usage_log_path
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(record) + "\n")


def _normalize_params(payload: dict[str, Any], profile: ProfileConfig | None) -> dict[str, Any]:
    """Strip unsupported request parameters using static per-profile allow/deny lists."""
    if profile is None:
        return payload

    cleaned = dict(payload)
    if profile.allow_params:
        allowed = (
            set(profile.allow_params) | _REQUIRED_PAYLOAD_KEYS | {"models", "provider", "plugins"}
        )
        cleaned = {k: v for k, v in cleaned.items() if k in allowed}

    for key in profile.deny_params:
        cleaned.pop(key, None)

    return cleaned


def _resolve_payload(body: dict[str, Any]) -> tuple[dict[str, Any], str, bool]:
    """Map virtual router/* model names and apply OpenRouter guardrails."""
    requested_model = str(body.get("model", "")).strip()
    if not requested_model:
        raise HTTPException(status_code=400, detail="Missing 'model' field")

    profile = profiles.get(requested_model)
    payload = _normalize_params(dict(body), profile)
    is_paid = True

    if profile is not None:
        is_paid = profile.paid
        payload["model"] = profile.model

        # Enforce max_tokens ceiling
        req_max = payload.get("max_tokens")
        if req_max is None or int(req_max) > profile.max_tokens:
            payload["max_tokens"] = profile.max_tokens

        # Apply fallback models if configured
        if profile.fallbacks:
            payload["models"] = [profile.model, *profile.fallbacks]

        # Apply provider routing preferences
        if profile.provider:
            payload.setdefault("provider", profile.provider)

        # Apply auto-router allowed_models filter when present
        if profile.allowed_models:
            existing_plugins = list(payload.get("plugins") or [])
            existing_plugins.append({"id": "auto-router", "allowed_models": profile.allowed_models})
            payload["plugins"] = existing_plugins
    else:
        # Direct passthrough model: still enforce a sane default max_tokens ceiling
        is_paid = not requested_model.endswith(":free") and requested_model != "openrouter/free"
        if payload.get("max_tokens") is None:
            payload["max_tokens"] = 4096

    if payload.get("stream"):
        stream_opts = dict(payload.get("stream_options") or {})
        stream_opts["include_usage"] = True
        payload["stream_options"] = stream_opts

    return payload, requested_model, is_paid


def _openrouter_headers() -> dict[str, str]:
    """Build headers for upstream OpenRouter requests."""
    if not settings.openrouter_api_key or settings.openrouter_api_key.startswith(
        "sk-or-v1-replace"
    ):
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY is not configured in .env")
    return {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": settings.openrouter_site_url,
        "X-Title": settings.openrouter_app_name,
    }


def _upstream_client() -> httpx.AsyncClient:
    """Create AsyncClient using injected test transport when present."""
    return httpx.AsyncClient(timeout=120.0, transport=app.state.upstream_transport)


def _record_usage(requested_model: str, actual_model: str, usage: dict[str, Any] | None) -> None:
    """Log token counts, cost, and context-size warnings."""
    usage = usage or {}
    prompt_tokens = int(usage.get("prompt_tokens", 0) or 0)
    completion_tokens = int(usage.get("completion_tokens", 0) or 0)
    cost_usd = float(usage.get("cost", 0.0) or 0.0)

    if prompt_tokens > 32000:
        logger.warning(
            "High context alert (%d prompt_tokens) on %s — consider starting a fresh task.",
            prompt_tokens,
            requested_model,
        )

    _append_usage_log(
        {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "profile": requested_model,
            "model": actual_model,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "cost_usd": cost_usd,
        }
    )


@app.get("/health")
def health() -> dict[str, Any]:
    """Health check and current monthly spend summary."""
    spend = _current_month_spend_usd()
    return {
        "status": "ok",
        "profiles_loaded": len(profiles),
        "month_spend_usd": spend,
        "soft_alert_usd": settings.soft_alert_usd,
        "monthly_cap_usd": settings.monthly_cap_usd,
    }


@app.get("/v1/models", dependencies=[Depends(_verify_auth)])
def list_models() -> dict[str, Any]:
    """Expose virtual router/* profiles in OpenAI /v1/models format."""
    now = int(time.time())
    data = [
        {
            "id": name,
            "object": "model",
            "created": now,
            "owned_by": "ops-router-router",
            "description": cfg.description,
        }
        for name, cfg in profiles.items()
    ]
    return {"object": "list", "data": data}


@app.post("/v1/chat/completions", dependencies=[Depends(_verify_auth)])
async def chat_completions(request: Request) -> Any:
    """Proxy chat completions (streaming & non-streaming) to OpenRouter."""
    body = await request.json()
    payload, requested_model, is_paid = _resolve_payload(body)

    spend = _current_month_spend_usd()
    if is_paid and spend >= settings.monthly_cap_usd:
        raise HTTPException(
            status_code=429,
            detail=(
                f"Monthly hard cap reached (${spend:.2f} / ${settings.monthly_cap_usd:.2f}). "
                "Use router/free or raise MONTHLY_CAP_USD."
            ),
        )
    if is_paid and spend >= settings.soft_alert_usd:
        logger.warning(
            "Soft spend alert: $%.2f / $%.2f reached this month.",
            spend,
            settings.monthly_cap_usd,
        )

    url = f"{settings.openrouter_base_url.rstrip('/')}/chat/completions"
    headers = _openrouter_headers()

    if not payload.get("stream"):
        async with _upstream_client() as client:
            resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            return JSONResponse(status_code=resp.status_code, content=resp.json())
        data = resp.json()
        _record_usage(requested_model, data.get("model", payload["model"]), data.get("usage"))
        return JSONResponse(status_code=resp.status_code, content=data)

    async def stream_openrouter() -> AsyncIterator[bytes]:
        actual_model = payload["model"]
        final_usage: dict[str, Any] | None = None
        async with _upstream_client() as client:
            async with client.stream("POST", url, headers=headers, json=payload) as resp:
                if resp.status_code >= 400:
                    err_bytes = await resp.aread()
                    yield err_bytes
                    return
                async for line in resp.aiter_lines():
                    if line.startswith("data: ") and line != "data: [DONE]":
                        try:
                            chunk = json.loads(line[6:])
                            actual_model = chunk.get("model", actual_model)
                            if chunk.get("usage"):
                                final_usage = chunk["usage"]
                        except json.JSONDecodeError:
                            pass
                    yield (line + "\n").encode("utf-8")
        _record_usage(requested_model, actual_model, final_usage)

    return StreamingResponse(stream_openrouter(), media_type="text/event-stream")
