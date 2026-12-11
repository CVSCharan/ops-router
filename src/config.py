"""Configuration and profile loading for the 9x-ops local gateway."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_PROFILES_PATH = BASE_DIR / "config" / "profiles.yaml"
DEFAULT_USAGE_LOG_PATH = BASE_DIR / "logs" / "usage.jsonl"


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables / .env."""

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    openrouter_api_key: str = ""
    gateway_api_key: str = "local-dev-key-change-me"
    gateway_host: str = "127.0.0.1"
    gateway_port: int = 4000
    soft_alert_usd: float = 10.0
    monthly_cap_usd: float = 15.0
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_site_url: str = "http://localhost:4000"
    openrouter_app_name: str = "9x-ops-gateway"
    profiles_path: Path = DEFAULT_PROFILES_PATH
    usage_log_path: Path = DEFAULT_USAGE_LOG_PATH


class ProfileConfig(BaseModel):
    """Routing configuration for a virtual model profile."""

    description: str = ""
    model: str
    allowed_models: list[str] = Field(default_factory=list)
    fallbacks: list[str] = Field(default_factory=list)
    max_tokens: int = 4096
    prompt_caching: bool = False
    allow_params: list[str] = Field(default_factory=list)
    deny_params: list[str] = Field(default_factory=list)
    provider: dict[str, Any] = Field(default_factory=dict)
    paid: bool = True


def load_profiles(path: Path | None = None) -> dict[str, ProfileConfig]:
    """Load virtual model profiles from YAML."""
    target = path if path is not None else DEFAULT_PROFILES_PATH
    if not target.exists():
        return {}
    raw = yaml.safe_load(target.read_text(encoding="utf-8")) or {}
    profiles_raw = raw.get("profiles", {})
    return {name: ProfileConfig(**cfg) for name, cfg in profiles_raw.items()}
