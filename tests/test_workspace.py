"""Tests for bidirectional VS Code / Antigravity .code-workspace support."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from src import gateway


def _auth_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_workspace_import_multi_folder_context_and_export(tmp_path: Path, monkeypatch) -> None:
    sub_a = tmp_path / "frontend"
    sub_b = tmp_path / "backend"
    sub_a.mkdir()
    sub_b.mkdir()
    (sub_b / "app.py").write_text("print('hello from backend')\n", encoding="utf-8")
    (sub_b / ".env").write_text("SECRET=should_not_leak\n", encoding="utf-8")
    (sub_a / "AGENTS.md").write_text(
        "# Workspace Rules\n- Keep tests hermetic.\n", encoding="utf-8"
    )

    # Reset any previous workspace state in tmp settings
    monkeypatch.setattr(gateway.settings, "data_dir", tmp_path / "data")
    gateway.settings.data_dir.mkdir(parents=True, exist_ok=True)

    def fake_runner(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        if cmd[:2] == ["git", "ls-files"]:
            files = [p.name for p in cwd.iterdir() if p.is_file()]
            return subprocess.CompletedProcess(cmd, 0, stdout="\n".join(files), stderr="")
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    gateway.app.state.context_runner = fake_runner
    client = TestClient(gateway.app)

    # 1. Default is No Workspace (no forced repo)
    r0 = client.get("/api/workspace", headers=_auth_headers())
    assert r0.status_code == 200
    assert r0.json()["active"] is False
    assert r0.json()["folders"] == []
    assert r0.json()["imported"] is False

    # 2. Import JSONC .code-workspace with comments and trailing commas
    jsonc = f"""
    // VS Code workspace
    {{
      "folders": [
        {{ "name": "web-ui", "path": "{sub_a.as_posix()}" }},
        {{ "name": "api-svc", "path": "{sub_b.as_posix()}" }},
      ],
      "settings": {{ "editor.tabSize": 2 }}
    }}
    """
    r_imp = client.post(
        "/api/workspace/import",
        headers=_auth_headers(),
        json={"content": jsonc, "name": "my-stack.code-workspace"},
    )
    assert r_imp.status_code == 200
    ws = r_imp.json()
    assert ws["imported"] is True
    assert ws["name"] == "my-stack"
    assert [f["name"] for f in ws["folders"]] == ["web-ui", "api-svc"]
    assert ws["rules_file"] == "AGENTS.md"

    r_rules = client.get("/api/context/snippet?kind=rules&folder=f0", headers=_auth_headers())
    assert r_rules.status_code == 200
    assert r_rules.json()["label"] == "rules:AGENTS.md"
    assert "Keep tests hermetic" in r_rules.json()["content"]

    # 3. Multi-folder @File listing & snippet read (while blocking .env)
    r_files = client.get("/api/context/files?folder=f1", headers=_auth_headers())
    assert r_files.status_code == 200
    assert "app.py" in r_files.json()["files"]
    assert ".env" not in r_files.json()["files"]

    r_snip = client.get(
        "/api/context/snippet?kind=file&path=app.py&folder=f1",
        headers=_auth_headers(),
    )
    assert r_snip.status_code == 200
    assert "hello from backend" in r_snip.json()["content"]

    r_secret = client.get(
        "/api/context/snippet?kind=file&path=.env&folder=f1",
        headers=_auth_headers(),
    )
    assert r_secret.status_code == 400

    # 4. Export .code-workspace contains folders + settings and zero secrets
    r_exp = client.get("/api/workspace/export", headers=_auth_headers())
    assert r_exp.status_code == 200
    exported = json.loads(r_exp.text)
    assert len(exported["folders"]) >= 2
    assert exported["settings"]["roo-cline.openAiBaseUrl"] == "http://127.0.0.1:4000/v1"
    assert gateway.settings.gateway_api_key not in r_exp.text
    assert gateway.settings.openrouter_api_key not in r_exp.text

    # 5. Reject missing directory
    r_bad = client.post(
        "/api/workspace/import",
        headers=_auth_headers(),
        json={"content": '{"folders":[{"path":"/nonexistent/dir/xyz"}]}'},
    )
    assert r_bad.status_code == 400

    # 6. Detach workspace returns to No Workspace (General Chat)
    r_rst = client.delete("/api/workspace", headers=_auth_headers())
    assert r_rst.status_code == 200
    assert r_rst.json()["active"] is False
    assert r_rst.json()["folders"] == []


def test_workspace_detects_git_branch_and_adds_folder(tmp_path: Path, monkeypatch) -> None:
    """Create workspace, detect .git/HEAD branch, add extra folder, switch, and delete."""
    data_dir = tmp_path / "data"
    repo_one = tmp_path / "app-one"
    extra_repo = tmp_path / "sibling-repo"
    (repo_one / ".git").mkdir(parents=True)
    (repo_one / ".git" / "HEAD").write_text("ref: refs/heads/main\n", encoding="utf-8")
    (extra_repo / ".git").mkdir(parents=True)
    (extra_repo / ".git" / "HEAD").write_text("ref: refs/heads/feat/ui\n", encoding="utf-8")

    monkeypatch.setattr(gateway.settings, "data_dir", data_dir)
    client = TestClient(gateway.app)

    # Create a named workspace from repo_one
    created = client.post(
        "/api/workspaces",
        headers=_auth_headers(),
        json={"name": "App Stack", "path": str(repo_one)},
    )
    assert created.status_code == 200
    ws_id = created.json()["id"]
    assert created.json()["active"] is True
    assert created.json()["folders"][0]["branch"] == "main"

    # Add second repo folder
    res = client.post(
        "/api/workspace/folders",
        headers=_auth_headers(),
        json={"path": str(extra_repo)},
    )
    assert res.status_code == 200
    folders = res.json()["folders"]
    assert len(folders) == 2
    assert folders[1]["name"] == "sibling-repo"
    assert folders[1]["branch"] == "feat/ui"

    # Detach and re-activate
    detached = client.post("/api/workspaces/none/activate", headers=_auth_headers())
    assert detached.status_code == 200
    assert detached.json()["active"] is False

    reactivated = client.post(f"/api/workspaces/{ws_id}/activate", headers=_auth_headers())
    assert reactivated.status_code == 200
    assert reactivated.json()["active"] is True

    # Delete saved workspace
    deleted = client.delete(f"/api/workspaces/{ws_id}", headers=_auth_headers())
    assert deleted.status_code == 200
    assert deleted.json()["active"] is False
    assert deleted.json()["workspaces"] == []

    bad = client.post(
        "/api/workspace/folders",
        headers=_auth_headers(),
        json={"path": str(tmp_path / "does-not-exist")},
    )
    assert bad.status_code == 400
