"""Hermetic tests for Custom MCP Servers registry, JSON import, and FinOps schema meter."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from src import gateway


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_mcp_registry_import_inspect_toggle_and_delete(tmp_path: Path, monkeypatch) -> None:
    """Custom MCP servers support mcpServers JSON import, secret masking, and tool inspection."""
    data_dir = tmp_path / "data"
    monkeypatch.setattr(gateway.settings, "data_dir", data_dir)

    def _fake_stdio(
        cmd: list[str], env: dict[str, str], stdin_text: str
    ) -> subprocess.CompletedProcess[str]:
        assert cmd[0] == "npx"
        assert env.get("API_TOKEN") == "super-secret-token-1234"
        tools_resp = {
            "jsonrpc": "2.0",
            "id": 2,
            "result": {
                "tools": [
                    {
                        "name": "resolve_library",
                        "description": "Resolve library docs " + ("x" * 9000),
                        "inputSchema": {"type": "object"},
                    },
                    {"name": "query_docs", "description": "Query docs", "inputSchema": {}},
                ]
            },
        }
        return subprocess.CompletedProcess(cmd, 0, stdout=json.dumps(tools_resp) + "\n", stderr="")

    monkeypatch.setattr(gateway.app.state, "mcp_stdio_runner", _fake_stdio, raising=False)
    client = TestClient(gateway.app)

    assert client.get("/api/mcp-servers").status_code == 401

    mcp_json = json.dumps(
        {
            "mcpServers": {
                "context7": {
                    "command": "npx",
                    "args": ["-y", "@upstash/context7-mcp"],
                    "env": {"API_TOKEN": "super-secret-token-1234"},
                }
            }
        }
    )
    imp = client.post("/api/mcp-servers", headers=_auth(), json={"mcp_json": mcp_json})
    assert imp.status_code == 200
    assert "super-secret-token-1234" not in imp.text
    srv = imp.json()["servers"][0]
    assert srv["id"] == "context7"
    assert srv["env_masked"]["API_TOKEN"].endswith("234")

    insp = client.post("/api/mcp-servers/context7/inspect", headers=_auth())
    assert insp.status_code == 200
    insp_body = insp.json()
    assert insp_body["servers"][0]["tool_count"] == 2
    assert insp_body["servers"][0]["tools"] == ["resolve_library", "query_docs"]
    assert insp_body["total_enabled_schema_tokens"] > 2000
    assert insp_body["high_overhead_warning"] is True

    toggled = client.patch("/api/mcp-servers/context7", headers=_auth(), json={"enabled": False})
    assert toggled.status_code == 200
    assert toggled.json()["total_enabled_schema_tokens"] == 0
    assert toggled.json()["high_overhead_warning"] is False

    deleted = client.delete("/api/mcp-servers/context7", headers=_auth())
    assert deleted.status_code == 200
    assert deleted.json()["servers"] == []
