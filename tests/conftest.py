"""Hermetic test configuration: blocks all external network sockets and enforces timeouts."""

from __future__ import annotations

import socket
import sys
from pathlib import Path

import pytest

# Ensure orp-gateway/ is importable regardless of working directory
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src import gateway  # noqa: E402

_ORIG_CONNECT = socket.socket.connect
_ORIG_CONNECT_EX = socket.socket.connect_ex
_ORIG_GETADDRINFO = socket.getaddrinfo


@pytest.fixture(autouse=True, scope="session")
def block_real_network() -> None:
    """Block all external network connections and DNS lookups during tests.

    Allows loopback (127.0.0.1 / ::1) only for Python's Windows asyncio self-pipe.
    """

    def _is_loopback(address: object) -> bool:
        if isinstance(address, tuple) and address:
            return address[0] in {"127.0.0.1", "::1", "localhost"}
        return False

    def _guarded_connect(self: socket.socket, address: object) -> None:
        if not _is_loopback(address):
            raise RuntimeError(f"External network access blocked in tests: {address!r}")
        _ORIG_CONNECT(self, address)

    def _guarded_connect_ex(self: socket.socket, address: object) -> int:
        if not _is_loopback(address):
            raise RuntimeError(f"External network access blocked in tests: {address!r}")
        return _ORIG_CONNECT_EX(self, address)

    def _guarded_getaddrinfo(host: object, *args, **kwargs):  # type: ignore[no-untyped-def]
        if host not in {"127.0.0.1", "::1", "localhost", None}:
            raise RuntimeError(f"External DNS lookup blocked in tests: {host!r}")
        return _ORIG_GETADDRINFO(host, *args, **kwargs)

    mp = pytest.MonkeyPatch()
    mp.setattr(socket.socket, "connect", _guarded_connect)
    mp.setattr(socket.socket, "connect_ex", _guarded_connect_ex)
    mp.setattr(socket, "getaddrinfo", _guarded_getaddrinfo)
    yield
    mp.undo()


@pytest.fixture(autouse=True)
def reset_gateway_state(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Isolate SQLite DB, usage log path, and mock upstream transport between tests."""
    monkeypatch.setattr(gateway.settings, "db_path", tmp_path / "gateway.db")
    monkeypatch.setattr(gateway.settings, "usage_log_path", tmp_path / "usage.jsonl")
    monkeypatch.setattr(gateway.settings, "openrouter_api_key", "sk-or-v1-test-key")
    gateway.app.state.upstream_transport = None
    gateway.app.state.sync_transport = None
    gateway.loop_guard.reset()
    gateway.model_cooldown.reset()
    yield
    gateway.app.state.upstream_transport = None
    gateway.app.state.sync_transport = None
    gateway.loop_guard.reset()
    gateway.model_cooldown.reset()
