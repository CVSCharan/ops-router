"""Hermetic tests for live profile editing (PUT /api/profiles/{role}) and auto-pick."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from fastapi.testclient import TestClient

from src import config, gateway


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_update_profile_persists_yaml_and_reloads_live(tmp_path: Path, monkeypatch) -> None:
    """PUT /api/profiles/{role} updates profiles.yaml and reloads gateway.profiles live."""
    profiles_file = tmp_path / "profiles.yaml"
    shutil.copyfile(config.DEFAULT_PROFILES_PATH, profiles_file)
    monkeypatch.setattr(gateway.settings, "profiles_path", profiles_file)
    original = dict(gateway.profiles)
    try:
        client = TestClient(gateway.app)

        assert client.put("/api/profiles/router/coding", json={"model": "x"}).status_code == 401

        bad = client.put(
            "/api/profiles/router/coding",
            headers=_auth(),
            json={"max_tokens": 10},
        )
        assert bad.status_code == 400

        res = client.put(
            "/api/profiles/router/coding",
            headers=_auth(),
            json={
                "model": "deepseek/deepseek-chat",
                "fallbacks": ["google/gemini-2.5-pro"],
                "max_tokens": 8192,
                "prompt_caching": True,
            },
        )
        assert res.status_code == 200
        assert res.json()["profile"]["model"] == "deepseek/deepseek-chat"
        assert gateway.profiles["router/coding"].model == "deepseek/deepseek-chat"
        assert gateway.profiles["router/coding"].max_tokens == 8192

        reloaded = config.load_profiles(profiles_file)
        assert reloaded["router/coding"].model == "deepseek/deepseek-chat"
    finally:
        gateway.profiles.clear()
        gateway.profiles.update(original)


def test_auto_pick_profiles_from_master_brain(tmp_path: Path, monkeypatch) -> None:
    """POST /api/profiles/auto-pick promotes Master Brain Top-5 picks into profiles."""
    profiles_file = tmp_path / "profiles.yaml"
    shutil.copyfile(config.DEFAULT_PROFILES_PATH, profiles_file)
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "master_brain_cache.json").write_text(
        json.dumps(
            {
                "categories": {
                    "code": {
                        "top": [
                            {
                                "id": "openai/gpt-5",
                                "level": "architect",
                                "supported_parameters": ["tools", "reasoning"],
                            },
                            {
                                "id": "anthropic/claude-sonnet-4",
                                "level": "architect",
                                "supported_parameters": ["tools"],
                            },
                        ]
                    },
                    "free": {"top": [{"id": "qwen/qwen3-coder:free", "is_free": True}]},
                }
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(gateway.settings, "profiles_path", profiles_file)
    monkeypatch.setattr(gateway.settings, "data_dir", data_dir)
    original = dict(gateway.profiles)
    try:
        client = TestClient(gateway.app)
        res = client.post("/api/profiles/auto-pick", headers=_auth())
        assert res.status_code == 200
        body = res.json()
        assert set(body["updated"]) == {"router/coding", "router/plan", "router/fast"}
        assert gateway.profiles["router/coding"].model == "openai/gpt-5"
        assert gateway.profiles["router/fast"].model == "qwen/qwen3-coder:free"
    finally:
        gateway.profiles.clear()
        gateway.profiles.update(original)
