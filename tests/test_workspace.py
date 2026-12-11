"""Tests for bidirectional VS Code / Antigravity .code-workspace support."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from src import gateway
from src.config import BASE_DIR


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

    # 1. Default workspace
    r0 = client.get("/api/workspace", headers=_auth_headers())
    assert r0.status_code == 200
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

    # 6. Reset workspace
    r_rst = client.delete("/api/workspace", headers=_auth_headers())
    assert r_rst.status_code == 200
    assert r_rst.json()["imported"] is False
    assert r_rst.json()["folders"][0]["path"] == str(BASE_DIR.resolve())


def test_workspace_detects_git_branch_and_adds_folder(tmp_path: Path, monkeypatch) -> None:
    """Workspace folders expose .git/HEAD branch and support adding extra repo directories."""
    data_dir = tmp_path / "data"
    extra_repo = tmp_path / "sibling-repo"
    (extra_repo / ".git").mkdir(parents=True)
    (extra_repo / ".git" / "HEAD").write_text("ref: refs/heads/feat/ui\n", encoding="utf-8")

    monkeypatch.setattr(gateway.settings, "data_dir", data_dir)
    client = TestClient(gateway.app)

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

    bad = client.post(
        "/api/workspace/folders",
        headers=_auth_headers(),
        json={"path": str(tmp_path / "does-not-exist")},
    )
    assert bad.status_code == 400
