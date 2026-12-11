"""Hermetic tests for workspace, git diff, and GitHub context attachment."""

from __future__ import annotations

import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from src import context_tools, gateway


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}


def test_context_blocks_secrets_and_path_traversal(tmp_path: Path) -> None:
    """Sensitive files (.env, *.db) and ../ traversal must be blocked."""
    (tmp_path / ".env").write_text("OPENROUTER_API_KEY=secret\n", encoding="utf-8")
    (tmp_path / "app.py").write_text("print('ok')\n", encoding="utf-8")

    for bad in (".env", "../etc/passwd", "gateway.db"):
        try:
            context_tools.read_file_snippet(tmp_path, bad)
            assert False, f"Expected ValueError for {bad}"
        except ValueError:
            pass

    ok = context_tools.read_file_snippet(tmp_path, "app.py")
    assert ok["label"] == "app.py"
    assert "print('ok')" in ok["content"]


def test_context_api_endpoints_with_mocked_runner(tmp_path: Path, monkeypatch) -> None:
    """/api/context/files and /api/context/snippet work hermetically with auth."""
    (tmp_path / "README.md").write_text("# ORP Gateway\n", encoding="utf-8")
    monkeypatch.setattr(gateway, "BASE_DIR", tmp_path)

    def fake_runner(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        if cmd[:2] == ["git", "ls-files"]:
            return subprocess.CompletedProcess(cmd, 0, stdout="README.md\n.env\n", stderr="")
        if cmd[:2] == ["git", "status"]:
            return subprocess.CompletedProcess(cmd, 0, stdout=" M README.md\n", stderr="")
        if cmd[:2] == ["git", "diff"]:
            return subprocess.CompletedProcess(cmd, 0, stdout="+hello\n", stderr="")
        if cmd[:2] == ["gh", "pr"]:
            pr_json = (
                '[{"number": 1, "title": "Test PR", "state": "OPEN", "headRefName": "feat/x"}]'
            )
            return subprocess.CompletedProcess(cmd, 0, stdout=pr_json, stderr="")
        if cmd[:2] == ["gh", "issue"]:
            return subprocess.CompletedProcess(
                cmd,
                0,
                stdout='[{"number": 2, "title": "Bug", "state": "OPEN"}]',
                stderr="",
            )
        return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="unknown")

    monkeypatch.setattr(gateway.app.state, "context_runner", fake_runner)
    client = TestClient(gateway.app)

    files = client.get("/api/context/files", headers=_auth())
    assert files.status_code == 200
    assert files.json()["files"] == ["README.md"]  # .env filtered out

    f_snip = client.get("/api/context/snippet?kind=file&path=README.md", headers=_auth())
    assert f_snip.status_code == 200
    assert "ORP Gateway" in f_snip.json()["content"]

    d_snip = client.get("/api/context/snippet?kind=diff", headers=_auth())
    assert d_snip.status_code == 200
    assert "+hello" in d_snip.json()["content"]

    g_snip = client.get("/api/context/snippet?kind=github", headers=_auth())
    assert g_snip.status_code == 200
    assert "Test PR" in g_snip.json()["content"]
