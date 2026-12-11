"""Tagged-release updater with automatic test gate and rollback."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path
from typing import Callable

from src.config import BASE_DIR

Runner = Callable[..., subprocess.CompletedProcess[str]]


def _default_runner(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False)


def _latest_semver_tag(tags_output: str) -> str | None:
    """Return the latest v* tag sorted by version, or None if no tags exist."""
    tags = [line.strip() for line in tags_output.splitlines() if line.strip().startswith("v")]
    if not tags:
        return None
    return tags[0]


def update_to_latest_tag(
    repo_root: Path | None = None,
    *,
    runner: Runner = _default_runner,
    dry_run: bool = False,
) -> tuple[int, str]:
    """Fetch git tags, checkout latest v* tag, run pytest, and roll back on failure."""
    root = repo_root if repo_root is not None else BASE_DIR

    prev_res = runner(["git", "rev-parse", "--abbrev-ref", "HEAD"], root)
    prev_ref = prev_res.stdout.strip() or "main"
    if prev_ref == "HEAD":
        sha_res = runner(["git", "rev-parse", "HEAD"], root)
        prev_ref = sha_res.stdout.strip() or "main"

    fetch_res = runner(["git", "fetch", "--tags", "--quiet"], root)
    if fetch_res.returncode != 0:
        return 1, f"git fetch --tags failed: {fetch_res.stderr.strip()}"

    tag_res = runner(["git", "tag", "--list", "v*", "--sort=-v:refname"], root)
    latest_tag = _latest_semver_tag(tag_res.stdout)
    if latest_tag is None:
        return 0, "No release tags (v*) found yet."

    if dry_run:
        return 0, f"Latest release tag: {latest_tag} (current: {prev_ref})"

    co_res = runner(["git", "checkout", "--quiet", latest_tag], root)
    if co_res.returncode != 0:
        return 1, f"Failed to checkout {latest_tag}: {co_res.stderr.strip()}"

    test_res = runner([sys.executable, "-m", "pytest", "-q"], root)
    if test_res.returncode != 0:
        runner(["git", "checkout", "--quiet", prev_ref], root)
        return 1, f"Tests failed on {latest_tag}; rolled back to {prev_ref}."

    return 0, f"Updated to verified tag {latest_tag} (tests passed)."
