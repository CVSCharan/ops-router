"""Read-only workspace, git diff, and GitHub context helpers for Web Chat."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any, Callable

from src import worktrees
from src.config import BASE_DIR

Runner = Callable[[list[str], Path], subprocess.CompletedProcess[str]]

_BLOCKED_NAMES = {".env", ".env.local", ".env.production", ".env.development"}
_BLOCKED_SUFFIXES = {".db", ".sqlite", ".sqlite3", ".pem", ".key", ".p12"}


def _default_runner(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False)


def _is_sensitive_path(rel: Path) -> bool:
    parts = [p.lower() for p in rel.parts]
    if ".git" in parts or ".venv" in parts or "node_modules" in parts:
        return True
    name = rel.name.lower()
    if name in _BLOCKED_NAMES or name.startswith(".env."):
        return True
    return rel.suffix.lower() in _BLOCKED_SUFFIXES


def resolve_context_root(base_dir: Path | None = None, task: str | None = None) -> Path:
    """Return workspace root or validated .worktrees/<task> directory."""
    root = (base_dir or BASE_DIR).resolve()
    if task and task.strip() and task.strip() != "none":
        safe_task = worktrees.validate_task_name(task)
        wt = (root / ".worktrees" / safe_task).resolve()
        if not wt.is_dir():
            raise ValueError(f"Worktree '{safe_task}' does not exist")
        return wt
    return root


def list_repo_files(
    root: Path,
    *,
    query: str = "",
    limit: int = 50,
    runner: Runner = _default_runner,
) -> list[str]:
    """List git-tracked non-sensitive files matching query."""
    res = runner(["git", "ls-files"], root)
    if res.returncode != 0:
        return []
    q = query.strip().lower()
    results: list[str] = []
    for line in res.stdout.splitlines():
        rel_str = line.strip()
        if not rel_str:
            continue
        rel = Path(rel_str)
        if _is_sensitive_path(rel):
            continue
        if q and q not in rel_str.lower():
            continue
        results.append(rel_str)
        if len(results) >= max(1, min(limit, 200)):
            break
    return results


def read_file_snippet(
    root: Path,
    rel_path: str,
    *,
    max_lines: int = 200,
) -> dict[str, Any]:
    """Safely read a bounded snippet from a workspace file."""
    cleaned = rel_path.strip()
    if not cleaned:
        raise ValueError("File path is required")
    resolved_root = root.resolve()
    target = (resolved_root / cleaned).resolve()
    if not target.is_relative_to(resolved_root):
        raise ValueError("Path traversal outside workspace is forbidden")
    rel = target.relative_to(resolved_root)
    if _is_sensitive_path(rel):
        raise ValueError("Access to sensitive or secret files is forbidden")
    if not target.is_file():
        raise ValueError(f"File not found: {cleaned}")

    lines = target.read_text(encoding="utf-8", errors="replace").splitlines()
    truncated = len(lines) > max_lines
    snippet = "\n".join(lines[:max_lines])
    if truncated:
        snippet += f"\n... (truncated: showing {max_lines} of {len(lines)} lines)"
    return {
        "kind": "file",
        "label": rel.as_posix(),
        "content": snippet,
        "truncated": truncated,
    }


def get_git_diff_snippet(
    root: Path,
    *,
    max_chars: int = 8000,
    runner: Runner = _default_runner,
) -> dict[str, Any]:
    """Return bounded git status and working-tree diff."""
    status = runner(["git", "status", "--short"], root)
    diff = runner(["git", "diff", "HEAD"], root)
    combined = (
        f"Git status:\n{status.stdout.strip() or '(clean)'}\n\n"
        f"Git diff:\n{diff.stdout.strip() or '(no uncommitted diff)'}"
    )
    truncated = len(combined) > max_chars
    if truncated:
        combined = combined[:max_chars] + "\n... (diff truncated)"
    return {
        "kind": "diff",
        "label": "git diff",
        "content": combined,
        "truncated": truncated,
    }


def get_github_summary(
    root: Path,
    *,
    limit: int = 10,
    runner: Runner = _default_runner,
) -> dict[str, Any]:
    """Fetch open GitHub PRs and issues via gh CLI if available."""
    try:
        prs = runner(
            ["gh", "pr", "list", "--limit", str(limit), "--json", "number,title,state,headRefName"],
            root,
        )
        issues = runner(
            ["gh", "issue", "list", "--limit", str(limit), "--json", "number,title,state"],
            root,
        )
    except OSError as exc:
        return {
            "kind": "github",
            "label": "GitHub PRs & Issues",
            "content": f"gh CLI unavailable: {exc}",
            "truncated": False,
        }

    parts: list[str] = []
    if prs.returncode == 0 and prs.stdout.strip():
        try:
            pr_list = json.loads(prs.stdout)
            parts.append("Open Pull Requests:")
            for pr in pr_list:
                parts.append(
                    f"- #{pr['number']} [{pr['state']}] {pr['title']} ({pr['headRefName']})"
                )
            if not pr_list:
                parts.append("- (none)")
        except json.JSONDecodeError:
            parts.append(prs.stdout.strip()[:1000])
    else:
        parts.append(f"Pull Requests unavailable: {prs.stderr.strip() or 'gh not authenticated'}")

    parts.append("")
    if issues.returncode == 0 and issues.stdout.strip():
        try:
            issue_list = json.loads(issues.stdout)
            parts.append("Open Issues:")
            for iss in issue_list:
                parts.append(f"- #{iss['number']} [{iss['state']}] {iss['title']}")
            if not issue_list:
                parts.append("- (none)")
        except json.JSONDecodeError:
            parts.append(issues.stdout.strip()[:1000])

    return {
        "kind": "github",
        "label": "GitHub PRs & Issues",
        "content": "\n".join(parts),
        "truncated": False,
    }
