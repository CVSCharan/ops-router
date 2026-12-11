"""Hermetic unit tests for M3 model discovery (sync-models) and 4-case smoke-test."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import yaml

from src import db, smoke_test, sync_models
from src.config import Settings


def _make_settings(tmp_path: Path) -> Settings:
    profiles_file = tmp_path / "profiles.yaml"
    profiles_file.write_text(
        yaml.safe_dump(
            {
                "profiles": {
                    "router/coding": {
                        "model": "anthropic/claude-sonnet-4",
                        "fallbacks": ["removed/old-model"],
                        "max_tokens": 4096,
                    },
                    "router/free": {
                        "model": "openrouter/free",
                        "fallbacks": [],
                        "max_tokens": 2048,
                        "paid": False,
                    },
                }
            },
            sort_keys=False,
        ),
        encoding="utf-8",
    )
    return Settings(
        openrouter_api_key="sk-or-v1-test-key",
        profiles_path=profiles_file,
        data_dir=tmp_path / "data",
        db_path=tmp_path / "data" / "gateway.db",
        usage_log_path=tmp_path / "logs" / "usage.jsonl",
    )


def test_sync_models_detects_new_drops_free_and_deprecated(tmp_path: Path) -> None:
    settings = _make_settings(tmp_path)
    (settings.data_dir).mkdir(parents=True, exist_ok=True)
    prev = [
        {
            "id": "anthropic/claude-sonnet-4",
            "context_length": 200000,
            "supported_parameters": ["tools"],
            "pricing": {"prompt": "0.000003", "completion": "0.000015"},
        }
    ]
    (settings.data_dir / "catalog_snapshot.json").write_text(json.dumps(prev), encoding="utf-8")

    live = [
        {
            "id": "anthropic/claude-sonnet-4",
            "context_length": 200000,
            "supported_parameters": ["tools"],
            "pricing": {"prompt": "0.000002", "completion": "0.000015"},
        },
        {
            "id": "qwen/qwen3-coder:free",
            "context_length": 131072,
            "supported_parameters": ["tools", "reasoning"],
            "pricing": {"prompt": "0", "completion": "0"},
        },
    ]

    transport = httpx.MockTransport(lambda req: httpx.Response(200, json={"data": live}))
    report = tmp_path / "docs" / "model-updates.md"
    diff = sync_models.sync_models(settings, apply=True, report_path=report, transport=transport)

    assert diff["total_live"] == 2
    assert len(diff["price_drops"]) == 1
    assert diff["new_free_models"] == ["qwen/qwen3-coder:free"]
    assert diff["coding_candidates"] == ["qwen/qwen3-coder:free"]
    assert diff["deprecated_in_profiles"] == [
        {"role": "router/coding", "model": "removed/old-model"}
    ]
    assert report.exists()
    assert "qwen/qwen3-coder:free" in report.read_text(encoding="utf-8")

    updated_profiles = yaml.safe_load(settings.profiles_path.read_text(encoding="utf-8"))
    assert "qwen/qwen3-coder:free" in updated_profiles["profiles"]["router/free"]["fallbacks"]
    assert "qwen/qwen3-coder:free" not in updated_profiles["profiles"]["router/coding"]["fallbacks"]


def test_smoke_test_passes_all_four_cases_and_records_sqlite(tmp_path: Path) -> None:
    settings = _make_settings(tmp_path)

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        if body.get("tools"):
            msg = {
                "role": "assistant",
                "tool_calls": [
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {"name": "read_file", "arguments": '{"path":"src/app.py"}'},
                    }
                ],
            }
        elif body.get("response_format"):
            msg = {"role": "assistant", "content": '{"status": "ok"}'}
        elif "add instead of subtract" in body["messages"][0]["content"]:
            msg = {"role": "assistant", "content": "def add(a, b):\n    return a + b"}
        else:
            msg = {"role": "assistant", "content": "17 * 24 = 408"}
        return httpx.Response(200, json={"choices": [{"message": msg}]})

    res = smoke_test.run_smoke_test(
        "anthropic/claude-sonnet-4",
        settings,
        transport=httpx.MockTransport(handler),
    )
    assert res["passed"] is True
    assert db.has_passed_smoke_run(settings.db_path, "anthropic/claude-sonnet-4") is True


def test_smoke_test_fails_when_tool_call_missing(tmp_path: Path) -> None:
    settings = _make_settings(tmp_path)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": "no tools"}}]})

    res = smoke_test.run_smoke_test(
        "weak/model",
        settings,
        transport=httpx.MockTransport(handler),
    )
    assert res["tool_call_ok"] is False
    assert res["passed"] is False
    assert db.has_passed_smoke_run(settings.db_path, "weak/model") is False
