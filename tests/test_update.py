"""Unit tests for M5 tagged-release updater."""

from __future__ import annotations

import subprocess
from pathlib import Path

from src import update


def _cp(rc: int = 0, stdout: str = "", stderr: str = "") -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess(args=[], returncode=rc, stdout=stdout, stderr=stderr)


def test_update_checks_out_latest_tag_and_keeps_on_pass(tmp_path: Path) -> None:
    calls: list[list[str]] = []

    def fake_runner(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        calls.append(cmd)
        if cmd[:2] == ["git", "rev-parse"]:
            return _cp(0, "main\n")
        if cmd[:2] == ["git", "tag"]:
            return _cp(0, "v0.2.0\nv0.1.0\n")
        return _cp(0, "")

    rc, msg = update.update_to_latest_tag(tmp_path, runner=fake_runner)
    assert rc == 0
    assert "v0.2.0" in msg
    assert ["git", "checkout", "--quiet", "v0.2.0"] in calls


def test_update_rolls_back_when_tests_fail(tmp_path: Path) -> None:
    calls: list[list[str]] = []

    def fake_runner(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
        calls.append(cmd)
        if cmd[:2] == ["git", "rev-parse"]:
            return _cp(0, "main\n")
        if cmd[:2] == ["git", "tag"]:
            return _cp(0, "v0.2.0\n")
        if "pytest" in cmd:
            return _cp(1, "", "test failed")
        return _cp(0, "")

    rc, msg = update.update_to_latest_tag(tmp_path, runner=fake_runner)
    assert rc == 1
    assert "rolled back to main" in msg
    assert ["git", "checkout", "--quiet", "main"] in calls
