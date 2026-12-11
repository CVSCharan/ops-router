"""Custom MCP servers registry (mcpServers JSON) with tool inspection & FinOps token meter."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any, Callable

import httpx

from src.config import Settings

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
StdioRunner = Callable[[list[str], dict[str, str], str], subprocess.CompletedProcess[str]]


def _registry_path(settings: Settings) -> Path:
    return settings.data_dir / "mcp_servers.json"


def _mask_dict(raw: dict[str, Any] | None) -> dict[str, str]:
    if not isinstance(raw, dict):
        return {}
    masked: dict[str, str] = {}
    for k, v in raw.items():
        s = str(v)
        masked[str(k)] = "••••" if len(s) <= 8 else f"{s[:3]}••••{s[-3:]}"
    return masked


def _read_raw(settings: Settings) -> dict[str, dict[str, Any]]:
    path = _registry_path(settings)
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        servers = data.get("mcpServers") if isinstance(data, dict) else None
        if isinstance(servers, dict):
            return {str(k): v for k, v in servers.items() if isinstance(v, dict)}
    except (OSError, ValueError):
        pass
    return {}


def _write_raw(settings: Settings, servers: dict[str, dict[str, Any]]) -> None:
    path = _registry_path(settings)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"mcpServers": servers}, indent=2), encoding="utf-8")


def list_mcp_servers(settings: Settings) -> dict[str, Any]:
    """Return configured MCP servers with masked env/headers and total schema token overhead."""
    raw = _read_raw(settings)
    items: list[dict[str, Any]] = []
    total_tokens = 0
    for sid, cfg in raw.items():
        enabled = bool(cfg.get("enabled", True))
        est_tokens = int(cfg.get("est_schema_tokens") or 0)
        if enabled:
            total_tokens += est_tokens
        transport = "http" if cfg.get("url") else "stdio"
        items.append(
            {
                "id": sid,
                "transport": transport,
                "command": str(cfg.get("command") or ""),
                "args": [str(a) for a in (cfg.get("args") or [])],
                "url": str(cfg.get("url") or ""),
                "env_keys": list((cfg.get("env") or {}).keys()),
                "env_masked": _mask_dict(cfg.get("env")),
                "enabled": enabled,
                "tool_count": int(cfg.get("tool_count") or 0),
                "est_schema_tokens": est_tokens,
                "tools": [str(t) for t in (cfg.get("tools") or [])],
            }
        )
    return {
        "servers": items,
        "total_enabled_schema_tokens": total_tokens,
        "high_overhead_warning": total_tokens > 2000,
    }


def upsert_mcp_server(
    settings: Settings,
    *,
    server_id: str,
    command: str = "",
    args: list[str] | None = None,
    url: str = "",
    env: dict[str, str] | None = None,
    headers: dict[str, str] | None = None,
    enabled: bool = True,
) -> dict[str, Any]:
    """Add or update a single stdio or HTTP MCP server."""
    sid = server_id.strip().lower()
    if not _ID_RE.match(sid):
        raise ValueError("Server ID must be 1–32 lowercase letters, digits, '-' or '_'")

    clean_cmd = command.strip()
    clean_url = url.strip()
    if not clean_cmd and not clean_url:
        raise ValueError("Provide either 'command' (stdio) or 'url' (http)")
    if clean_url and not (clean_url.startswith("http://") or clean_url.startswith("https://")):
        raise ValueError("HTTP MCP url must start with http:// or https://")

    servers = _read_raw(settings)
    prev = servers.get(sid, {})
    entry: dict[str, Any] = {
        "enabled": enabled,
        "tool_count": int(prev.get("tool_count") or 0),
        "est_schema_tokens": int(prev.get("est_schema_tokens") or 0),
        "tools": list(prev.get("tools") or []),
    }
    if clean_cmd:
        entry["command"] = clean_cmd
        entry["args"] = [str(a) for a in (args or []) if str(a).strip()]
        if env:
            entry["env"] = {str(k): str(v) for k, v in env.items() if str(k).strip()}
    else:
        entry["url"] = clean_url
        if headers:
            entry["headers"] = {str(k): str(v) for k, v in headers.items() if str(k).strip()}

    servers[sid] = entry
    _write_raw(settings, servers)
    return list_mcp_servers(settings)


def import_mcp_servers_json(settings: Settings, raw_json: str) -> dict[str, Any]:
    """Import standard Claude/Cursor/Antigravity {"mcpServers": {...}} JSON."""
    try:
        parsed = json.loads(raw_json)
    except ValueError as exc:
        raise ValueError(f"Invalid MCP JSON: {exc}") from exc

    block = parsed.get("mcpServers") if isinstance(parsed, dict) else None
    if not isinstance(block, dict) or not block:
        raise ValueError("JSON must contain a non-empty 'mcpServers' object")

    for raw_id, cfg in block.items():
        if not isinstance(cfg, dict):
            continue
        sid = re.sub(r"[^a-z0-9_-]", "-", str(raw_id).strip().lower()).strip("-")[:32]
        if not sid:
            continue
        upsert_mcp_server(
            settings,
            server_id=sid,
            command=str(cfg.get("command") or ""),
            args=[str(a) for a in (cfg.get("args") or [])],
            url=str(cfg.get("url") or ""),
            env=cfg.get("env") if isinstance(cfg.get("env"), dict) else None,
            headers=cfg.get("headers") if isinstance(cfg.get("headers"), dict) else None,
            enabled=bool(cfg.get("enabled", True)),
        )
    return list_mcp_servers(settings)


def toggle_mcp_server(settings: Settings, server_id: str, enabled: bool) -> dict[str, Any]:
    """Enable or disable a configured MCP server."""
    servers = _read_raw(settings)
    sid = server_id.strip().lower()
    if sid not in servers:
        raise ValueError(f"MCP server '{sid}' not found")
    servers[sid]["enabled"] = bool(enabled)
    _write_raw(settings, servers)
    return list_mcp_servers(settings)


def delete_mcp_server(settings: Settings, server_id: str) -> bool:
    """Remove an MCP server from the registry."""
    servers = _read_raw(settings)
    sid = server_id.strip().lower()
    if sid not in servers:
        return False
    del servers[sid]
    _write_raw(settings, servers)
    return True


def _default_stdio_runner(
    cmd: list[str],
    env: dict[str, str],
    stdin_text: str,
) -> subprocess.CompletedProcess[str]:
    import os

    merged_env = {**os.environ, **env}
    return subprocess.run(
        cmd,
        input=stdin_text,
        capture_output=True,
        text=True,
        timeout=8.0,
        env=merged_env,
        check=False,
    )


def inspect_mcp_server(
    settings: Settings,
    server_id: str,
    *,
    stdio_runner: StdioRunner = _default_stdio_runner,
    http_transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Query initialize + tools/list on an MCP server and estimate schema token overhead."""
    servers = _read_raw(settings)
    sid = server_id.strip().lower()
    if sid not in servers:
        raise ValueError(f"MCP server '{sid}' not found")
    cfg = servers[sid]

    tools: list[dict[str, Any]] = []
    if cfg.get("url"):
        url = str(cfg["url"])
        headers = {"Content-Type": "application/json", **(cfg.get("headers") or {})}
        with httpx.Client(timeout=8.0, transport=http_transport) as client:
            resp = client.post(
                url,
                headers=headers,
                json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
            )
            resp.raise_for_status()
            payload = resp.json()
            tools = ((payload.get("result") or {}).get("tools")) or []
    else:
        cmd = [str(cfg.get("command") or ""), *[str(a) for a in (cfg.get("args") or [])]]
        stdin_payload = (
            json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
            + "\n"
            + json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"})
            + "\n"
            + json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
            + "\n"
        )
        res = stdio_runner(
            cmd, {str(k): str(v) for k, v in (cfg.get("env") or {}).items()}, stdin_payload
        )
        for line in res.stdout.splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if isinstance(msg, dict) and msg.get("id") == 2:
                tools = ((msg.get("result") or {}).get("tools")) or []
                break

    tool_names = [str(t.get("name")) for t in tools if isinstance(t, dict) and t.get("name")]
    est_tokens = max(1, len(json.dumps(tools)) // 4) if tools else 0
    cfg["tool_count"] = len(tool_names)
    cfg["est_schema_tokens"] = est_tokens
    cfg["tools"] = tool_names[:30]
    _write_raw(settings, servers)
    return list_mcp_servers(settings)
