"""Hermes Agent detection and subprocess SSE bridge for ORP Gateway."""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import re
import shutil
import subprocess
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from src.config import BASE_DIR, Settings
from src.context_tools import resolve_context_root

_SAFE_SESSION_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_VERSION_CACHE: dict[str, str | None] = {}


def find_hermes_binary() -> str | None:
    """Locate the Hermes Agent CLI binary on PATH or standard install locations."""
    env_bin = os.environ.get("HERMES_BIN", "").strip()
    if env_bin and Path(env_bin).is_file():
        return str(Path(env_bin))
    found = shutil.which("hermes")
    if found:
        return found
    local_bin = Path.home() / ".local" / "bin" / "hermes"
    if local_bin.is_file():
        return str(local_bin)
    return None


def _read_hermes_version(binary_path: str) -> str | None:
    """Read and cache the Hermes Agent version string."""
    if binary_path in _VERSION_CACHE:
        return _VERSION_CACHE[binary_path]
    version: str | None = None
    try:
        proc = subprocess.run(
            [binary_path, "--version"],
            capture_output=True,
            text=True,
            timeout=3.0,
            check=False,
        )
        first_line = (proc.stdout or proc.stderr or "").strip().splitlines()
        if first_line:
            version = first_line[0].strip()[:120]
    except (OSError, subprocess.SubprocessError):
        version = None
    _VERSION_CACHE[binary_path] = version
    return version


def get_hermes_status() -> dict[str, Any]:
    """Return installation and gateway-readiness metadata for Hermes Agent."""
    binary_path = find_hermes_binary()
    if not binary_path:
        return {
            "installed": False,
            "connected": False,
            "binary_path": None,
            "version": None,
        }
    return {
        "installed": True,
        "connected": True,
        "binary_path": binary_path,
        "version": _read_hermes_version(binary_path),
    }


def build_hermes_env(settings: Settings, task_id: str | None = None) -> dict[str, str]:
    """Build a sanitized child environment pointing Hermes at the local gateway."""
    env = dict(os.environ)
    env.pop("OPENROUTER_API_KEY", None)
    gateway_v1 = f"http://{settings.gateway_host}:{settings.gateway_port}/v1"
    env["OPENAI_BASE_URL"] = gateway_v1
    env["OPENAI_API_KEY"] = settings.gateway_api_key
    env["ORP_GATEWAY_URL"] = gateway_v1
    env["PYTHONUNBUFFERED"] = "1"
    if task_id and task_id.strip() and task_id.strip() != "none":
        env["X_ORP_TASK_ID"] = task_id.strip()
    return env


def resolve_hermes_cwd(
    settings: Settings,
    *,
    task_id: str | None = None,
    folder_id: str | None = None,
) -> Path:
    """Resolve the working directory for a Hermes run from active workspace/worktree."""
    return resolve_context_root(
        base_dir=BASE_DIR,
        task=task_id,
        folder_id=folder_id,
        settings=settings,
    )


async def stream_hermes_sse(
    *,
    binary_path: str,
    prompt: str,
    model: str,
    cwd: Path,
    env: dict[str, str],
    session_id: str | None = None,
    on_complete: Any = None,
) -> AsyncIterator[bytes]:
    """Run Hermes Agent in oneshot mode and stream stdout/stderr as OpenAI SSE."""
    cmd = [
        binary_path,
        "chat",
        "--query-file",
        "-",
        "--oneshot",
        "--model",
        model or "router/coding",
        "--in",
        str(cwd),
    ]
    if session_id and _SAFE_SESSION_RE.match(session_id.strip()):
        cmd.extend(["--continue", f"orp-{session_id.strip()}", "--create-if-missing"])

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
        cwd=str(cwd),
        env=env,
    )

    chunks: list[str] = []
    try:
        if proc.stdin is not None:
            proc.stdin.write(prompt.encode("utf-8"))
            await proc.stdin.drain()
            proc.stdin.close()

        if proc.stdout is not None:
            while True:
                raw = await proc.stdout.readline()
                if not raw:
                    break
                text = raw.decode("utf-8", errors="replace")
                chunks.append(text)
                payload = json.dumps({"choices": [{"delta": {"content": text}}]})
                yield f"data: {payload}\n\n".encode("utf-8")

        rc = await proc.wait()
        if rc != 0 and not chunks:
            err_msg = f"Hermes Agent exited with status {rc}."
            chunks.append(err_msg)
            payload = json.dumps({"choices": [{"delta": {"content": err_msg}}]})
            yield f"data: {payload}\n\n".encode("utf-8")
        yield b"data: [DONE]\n\n"
    finally:
        if proc.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                proc.terminate()
            with contextlib.suppress(Exception):
                await asyncio.wait_for(proc.wait(), timeout=2.0)
        if on_complete is not None:
            with contextlib.suppress(Exception):
                on_complete("".join(chunks))
