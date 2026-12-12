"""Hermetic tests for Master Brain categorized catalog, USD/INR pricing, and Top-5 ranking."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from src import cli, gateway, master_brain
from src.config import Settings


def _sample_catalog() -> dict:
    return {
        "data": [
            {
                "id": "anthropic/claude-sonnet-4",
                "name": "Claude Sonnet 4",
                "context_length": 200000,
                "supported_parameters": ["tools", "structured_outputs"],
                "architecture": {
                    "input_modalities": ["text", "image"],
                    "output_modalities": ["text"],
                },
                "pricing": {"prompt": "0.000003", "completion": "0.000015"},
            },
            {
                "id": "qwen/qwen-2.5-coder-32b-instruct:free",
                "name": "Qwen 2.5 Coder 32B Free",
                "context_length": 32768,
                "supported_parameters": ["tools"],
                "architecture": {"input_modalities": ["text"], "output_modalities": ["text"]},
                "pricing": {"prompt": "0", "completion": "0"},
            },
            {
                "id": "meta-llama/llama-3.3-70b-instruct:free",
                "name": "Llama 3.3 70B Free",
                "context_length": 131072,
                "supported_parameters": [],
                "architecture": {"input_modalities": ["text"], "output_modalities": ["text"]},
                "pricing": {"prompt": "0", "completion": "0"},
            },
        ]
    }


def test_master_brain_refresh_api_and_currency(tmp_path: Path, monkeypatch) -> None:
    """Master Brain scores models by category, computes USD/INR, and caches snapshot."""
    db_path = tmp_path / "gateway.db"
    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "data_dir", tmp_path / "data")
    monkeypatch.setattr(gateway.settings, "usd_inr_rate", 85.0)
    monkeypatch.setattr(
        gateway.app.state,
        "sync_transport",
        httpx.MockTransport(lambda _req: httpx.Response(200, json=_sample_catalog())),
    )

    client = TestClient(gateway.app)
    headers = {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}

    res = client.post("/api/master-brain/refresh", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["total_models"] == 3
    assert body["categories"]["code"]["available_count"] == 2
    assert body["categories"]["free"]["available_count"] == 2
    assert body["categories"]["video"]["available_count"] == 0

    sonnet = next(
        m for m in body["categories"]["code"]["top"] if m["id"] == "anthropic/claude-sonnet-4"
    )
    assert sonnet["prompt_usd_1m"] == 3.0
    assert sonnet["prompt_inr_1m"] == 255.0
    assert sonnet["level"] == "architect"

    cached = client.get("/api/master-brain", headers=headers)
    assert cached.status_code == 200
    assert cached.json()["total_models"] == 3


def test_cli_brain_reads_cached_snapshot(
    tmp_path: Path,
    monkeypatch,
    capsys,
) -> None:
    """orp-gateway brain prints cached Top-5 picks for a category."""
    settings = gateway.Settings(data_dir=tmp_path / "data", db_path=tmp_path / "gateway.db")
    transport = httpx.MockTransport(lambda _req: httpx.Response(200, json=_sample_catalog()))
    master_brain.refresh_master_brain(settings, transport=transport, top_n=5)

    monkeypatch.setattr(
        cli,
        "Settings",
        lambda **_kw: settings,
    )
    rc = cli.cmd_brain(refresh=False, category="free", repo_root=tmp_path)
    assert rc == 0
    out = capsys.readouterr().out
    assert "Master Brain [free]" in out
    assert ":free" in out
    assert (
        json.loads((settings.data_dir / "master_brain_cache.json").read_text())["total_models"] == 3
    )


def test_score_model_includes_detail_and_telemetry_metadata() -> None:
    """score_model exposes OpenRouter spec metadata and local telemetry."""
    raw = {
        "id": "anthropic/claude-sonnet-4",
        "name": "Claude Sonnet 4",
        "description": "Fast frontier coding model.",
        "created": 1747872000,
        "context_length": 200000,
        "architecture": {
            "tokenizer": "Claude",
            "input_modalities": ["text", "image"],
            "output_modalities": ["text"],
        },
        "top_provider": {"max_completion_tokens": 64000, "is_moderated": True},
        "supported_parameters": ["tools", "reasoning"],
        "pricing": {
            "prompt": "0.000003",
            "completion": "0.000015",
            "input_cache_read": "0.0000003",
        },
    }
    scored = master_brain.score_model(
        raw,
        local_stats={
            "anthropic/claude-sonnet-4": {
                "pulls": 10.0,
                "successes": 9.0,
                "fallbacks": 1.0,
                "loops": 0.0,
            }
        },
        smoke_passed={"anthropic/claude-sonnet-4"},
        usd_inr_rate=85.0,
    )
    assert scored["description"] == "Fast frontier coding model."
    assert scored["created"] == 1747872000
    assert scored["max_completion_tokens"] == 64000
    assert scored["is_moderated"] is True
    assert scored["tokenizer"] == "Claude"
    assert scored["cache_read_usd_1m"] == 0.3
    assert scored["cache_read_inr_1m"] == 25.5
    assert scored["local_telemetry"] == {
        "pulls": 10,
        "successes": 9,
        "fallbacks": 1,
        "loops": 0,
        "smoke_passed": True,
    }


def test_fetch_model_endpoints_parses_providers(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/models/qwen/qwen3.7-flash/endpoints")
        return httpx.Response(
            200,
            json={
                "data": {
                    "id": "qwen/qwen3.7-flash",
                    "endpoints": [
                        {
                            "name": "Alibaba | qwen3.7-flash",
                            "provider_name": "Alibaba",
                            "quantization": "bf16",
                            "status": 0,
                            "context_length": 1000000,
                            "max_completion_tokens": 32768,
                            "pricing": {"prompt": "0.00000003", "completion": "0.00000013"},
                        }
                    ],
                }
            },
        )

    settings = Settings(data_dir=tmp_path / "data", usd_inr_rate=85.0)
    res = master_brain.fetch_model_endpoints(
        settings,
        "qwen/qwen3.7-flash:free",
        transport=httpx.MockTransport(handler),
    )
    assert res["model"] == "qwen/qwen3.7-flash:free"
    assert len(res["endpoints"]) == 1
    assert res["endpoints"][0]["provider_name"] == "Alibaba"
    assert res["endpoints"][0]["quantization"] == "bf16"
    assert res["endpoints"][0]["prompt_usd_1m"] == 0.03
    assert res["endpoints"][0]["prompt_inr_1m"] == 2.55
