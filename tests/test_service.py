"""Unit tests for cross-platform autostart service definitions (M4)."""

from __future__ import annotations

import plistlib
from pathlib import Path

from src import cli, service


def test_render_linux_systemd_unit() -> None:
    unit = service.render_linux_systemd_unit(Path("/usr/bin/python3"), Path("/opt/orp-gateway"))
    assert "ExecStart=/usr/bin/python3 -m src.cli serve --host 127.0.0.1 --port 4000" in unit
    assert "WantedBy=default.target" in unit


def test_render_macos_launchd_plist() -> None:
    raw = service.render_macos_launchd_plist(
        Path("/usr/local/bin/python3"),
        Path("/Users/dev/orp-gateway"),
        Path("/Users/dev/Library/Logs/orp-gateway"),
    )
    parsed = plistlib.loads(raw)
    assert parsed["Label"] == service.MACOS_LABEL
    assert "127.0.0.1" in parsed["ProgramArguments"]
    assert "0.0.0.0" not in parsed["ProgramArguments"]


def test_render_windows_task_xml() -> None:
    xml = service.render_windows_task_xml(Path("C:/Python313/python.exe"), Path("D:/orp-gateway"))
    assert "serve --host 127.0.0.1 --port 4000" in xml
    assert "<LogonTrigger>" in xml


def test_cli_service_install_dry_run(capsys) -> None:
    rc = cli.main(["service", "install", "--dry-run"])
    assert rc == 0
    out = capsys.readouterr().out
    assert "Service file:" in out
    assert "127.0.0.1" in out
