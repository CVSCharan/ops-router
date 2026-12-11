"""Four-case smoke-test promotion gate for primary and fallback models."""

from __future__ import annotations

import json
from typing import Any

import httpx

from src import db
from src.config import Settings


def _call_model(
    model_id: str,
    payload: dict[str, Any],
    settings: Settings,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Send a small capped request to OpenRouter for smoke validation."""
    if not settings.openrouter_api_key or settings.openrouter_api_key.startswith(
        "sk-or-v1-replace"
    ):
        raise RuntimeError("OPENROUTER_API_KEY is not configured in .env")

    url = f"{settings.openrouter_base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": settings.openrouter_site_url,
        "X-Title": settings.openrouter_app_name,
    }
    req_body = {"model": model_id, "max_tokens": 256, **payload}
    with httpx.Client(timeout=30.0, transport=transport) as client:
        resp = client.post(url, headers=headers, json=req_body)
        resp.raise_for_status()
        return resp.json()


def _message_from_response(data: dict[str, Any]) -> dict[str, Any]:
    choices = data.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        return {}
    msg = choices[0].get("message")
    return msg if isinstance(msg, dict) else {}


def run_smoke_test(
    model_id: str,
    settings: Settings,
    *,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Run the 4-case promotion gate (tool_call, diff_edit, json_mode, reasoning)."""
    # 1. tool_call
    tool_ok = False
    try:
        r1 = _call_model(
            model_id,
            {
                "messages": [{"role": "user", "content": "Read file src/app.py using read_file."}],
                "tools": [
                    {
                        "type": "function",
                        "function": {
                            "name": "read_file",
                            "description": "Read a file path",
                            "parameters": {
                                "type": "object",
                                "properties": {"path": {"type": "string"}},
                                "required": ["path"],
                            },
                        },
                    }
                ],
            },
            settings,
            transport=transport,
        )
        msg1 = _message_from_response(r1)
        tcs = msg1.get("tool_calls") or []
        tool_ok = bool(tcs and tcs[0].get("function", {}).get("name") == "read_file")
    except Exception:
        tool_ok = False

    # 2. diff_edit
    diff_ok = False
    try:
        r2 = _call_model(
            model_id,
            {
                "messages": [
                    {
                        "role": "user",
                        "content": (
                            "Fix `def add(a, b): return a - b` to add instead of subtract. "
                            "Reply with only the corrected Python function."
                        ),
                    }
                ]
            },
            settings,
            transport=transport,
        )
        txt2 = str(_message_from_response(r2).get("content") or "")
        diff_ok = "def add" in txt2 and ("a + b" in txt2 or "a+b" in txt2)
    except Exception:
        diff_ok = False

    # 3. json_mode
    json_ok = False
    try:
        r3 = _call_model(
            model_id,
            {
                "messages": [
                    {
                        "role": "user",
                        "content": 'Return strict JSON only: {"status": "ok"}',
                    }
                ],
                "response_format": {"type": "json_object"},
            },
            settings,
            transport=transport,
        )
        txt3 = str(_message_from_response(r3).get("content") or "").strip()
        parsed = json.loads(txt3)
        json_ok = isinstance(parsed, dict) and parsed.get("status") == "ok"
    except Exception:
        json_ok = False

    # 4. reasoning
    reasoning_ok = False
    try:
        r4 = _call_model(
            model_id,
            {
                "messages": [
                    {
                        "role": "user",
                        "content": "What is 17 * 24? Include the exact integer answer.",
                    }
                ]
            },
            settings,
            transport=transport,
        )
        txt4 = str(_message_from_response(r4).get("content") or "")
        reasoning_ok = "408" in txt4
    except Exception:
        reasoning_ok = False

    passed = db.record_smoke_run(
        settings.db_path,
        model=model_id,
        tool_call_ok=tool_ok,
        diff_edit_ok=diff_ok,
        json_mode_ok=json_ok,
        reasoning_ok=reasoning_ok,
    )
    return {
        "model": model_id,
        "tool_call_ok": tool_ok,
        "diff_edit_ok": diff_ok,
        "json_mode_ok": json_ok,
        "reasoning_ok": reasoning_ok,
        "passed": passed,
    }
