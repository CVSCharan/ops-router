"""Read-only workspace, git diff, and GitHub context helpers for Web Chat."""

from __future__ import annotations

import json
import re
import subprocess
import uuid
from pathlib import Path
from typing import Any, Callable

from src import worktrees
from src.config import BASE_DIR, Settings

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


def resolve_context_root(
    base_dir: Path | None = None,
    task: str | None = None,
    *,
    folder_id: str | None = None,
    settings: Settings | None = None,
) -> Path:
    """Return active workspace folder, or .worktrees/<task> inside it."""
    root = (base_dir or BASE_DIR).resolve()
    if settings is not None:
        ws = get_active_workspace(settings, base_dir=root)
        if ws["active"] and ws["folders"]:
            if folder_id and folder_id.strip():
                for folder in ws["folders"]:
                    if folder["id"] == folder_id.strip():
                        candidate = Path(folder["path"]).resolve()
                        if candidate.is_dir():
                            root = candidate
                            break
                else:
                    raise ValueError(f"Workspace folder '{folder_id}' not found")
            else:
                first_candidate = Path(ws["folders"][0]["path"]).resolve()
                if first_candidate.is_dir():
                    root = first_candidate
        elif folder_id and folder_id.strip():
            raise ValueError("No workspace selected — create or open a workspace first")
    if task and task.strip() and task.strip() != "none":
        safe_task = worktrees.validate_task_name(task)
        wt = (root / ".worktrees" / safe_task).resolve()
        if not wt.is_dir():
            raise ValueError(f"Worktree '{safe_task}' does not exist")
        return wt
    return root


def _strip_jsonc(raw: str) -> str:
    """Strip // comments and trailing commas from VS Code .code-workspace JSONC."""
    no_line_comments = re.sub(r"(?m)^\s*//.*$", "", raw)
    no_trailing_commas = re.sub(r",\s*([}\]])", r"\1", no_line_comments)
    return no_trailing_commas.strip()


def _workspaces_registry_path(settings: Settings) -> Path:
    return settings.data_dir / "workspaces.json"


def _load_registry(settings: Settings) -> dict[str, Any]:
    reg_file = _workspaces_registry_path(settings)
    if reg_file.exists():
        try:
            data = json.loads(reg_file.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("workspaces"), list):
                return {
                    "active_id": data.get("active_id"),
                    "workspaces": [w for w in data["workspaces"] if isinstance(w, dict)],
                }
        except (OSError, ValueError):
            pass
    return {"active_id": None, "workspaces": []}


def _save_registry(settings: Settings, registry: dict[str, Any]) -> None:
    reg_file = _workspaces_registry_path(settings)
    reg_file.parent.mkdir(parents=True, exist_ok=True)
    reg_file.write_text(json.dumps(registry, indent=2), encoding="utf-8")


def _detect_workspace_files(base_dir: Path) -> list[str]:
    files: list[str] = []
    for p in sorted(base_dir.glob("*.code-workspace")):
        if p.is_file():
            files.append(p.name)
    return files[:20]


def _detect_rules_file(root: Path) -> str | None:
    for name in ("AGENTS.md", ".roorules", ".cursorrules"):
        if (root / name).is_file():
            return name
    return None


def _detect_git_branch(root: Path) -> str | None:
    """Read active git branch from .git/HEAD without spawning a subprocess."""
    head = root / ".git" / "HEAD"
    if not head.is_file():
        return None
    try:
        raw = head.read_text(encoding="utf-8", errors="ignore").strip()
    except OSError:
        return None
    if raw.startswith("ref: refs/heads/"):
        return raw.removeprefix("ref: refs/heads/").strip() or None
    if raw:
        return raw[:7]
    return None


def get_active_workspace(settings: Settings, *, base_dir: Path | None = None) -> dict[str, Any]:
    """Return the active workspace (or empty No Workspace state) plus all saved workspaces."""
    root = (base_dir or BASE_DIR).resolve()
    detected = _detect_workspace_files(root)
    reg = _load_registry(settings)
    active_id = reg.get("active_id")
    saved_list: list[dict[str, Any]] = []
    active_ws: dict[str, Any] | None = None

    for ws in reg["workspaces"]:
        ws_id = str(ws.get("id") or "")
        ws_name = str(ws.get("name") or "Workspace")
        valid_folders = []
        for f in ws.get("folders", []):
            if not isinstance(f, dict):
                continue
            fp = Path(str(f.get("path", "")))
            if not fp.is_dir():
                continue
            valid_folders.append({**f, "branch": _detect_git_branch(fp.resolve())})
        if not ws_id or not valid_folders:
            continue
        is_active = ws_id == active_id
        saved_list.append(
            {
                "id": ws_id,
                "name": ws_name,
                "imported": bool(ws.get("imported", False)),
                "folder_count": len(valid_folders),
                "active": is_active,
            }
        )
        if is_active:
            first_dir = Path(valid_folders[0]["path"]).resolve()
            active_ws = {
                "id": ws_id,
                "name": ws_name,
                "active": True,
                "imported": bool(ws.get("imported", False)),
                "folders": valid_folders,
                "detected_files": detected,
                "rules_file": _detect_rules_file(first_dir),
                "workspaces": saved_list,
            }

    if active_ws is not None:
        return active_ws

    return {
        "id": None,
        "name": "No Workspace",
        "active": False,
        "imported": False,
        "folders": [],
        "detected_files": detected,
        "rules_file": None,
        "workspaces": saved_list,
    }


def create_workspace(
    settings: Settings,
    *,
    name: str,
    paths: list[str],
    imported: bool = False,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Create and activate a named workspace from one or more existing local directories."""
    root = (base_dir or BASE_DIR).resolve()
    cleaned_paths = [p.strip() for p in paths if str(p).strip()]
    if not cleaned_paths:
        raise ValueError("Provide at least one repository or folder path")

    folders: list[dict[str, str]] = []
    seen: set[Path] = set()
    for idx, raw_p in enumerate(cleaned_paths[:16]):
        cand = Path(raw_p)
        resolved = cand.resolve() if cand.is_absolute() else (root / cand).resolve()
        if not resolved.is_dir():
            raise ValueError(f"Directory does not exist: {raw_p}")
        if resolved in seen:
            continue
        seen.add(resolved)
        folders.append({"id": f"f{idx}", "name": resolved.name, "path": str(resolved)})

    ws_name = name.strip() or folders[0]["name"]
    ws_id = f"ws-{uuid.uuid4().hex[:8]}"
    reg = _load_registry(settings)
    reg["workspaces"].append(
        {"id": ws_id, "name": ws_name, "imported": imported, "folders": folders}
    )
    reg["active_id"] = ws_id
    _save_registry(settings, reg)
    return get_active_workspace(settings, base_dir=root)


def activate_workspace(
    settings: Settings,
    workspace_id: str | None,
    *,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Switch active workspace by ID, or detach to No Workspace ('none')."""
    reg = _load_registry(settings)
    if not workspace_id or workspace_id == "none":
        reg["active_id"] = None
        _save_registry(settings, reg)
        return get_active_workspace(settings, base_dir=base_dir)
    if not any(str(w.get("id")) == workspace_id for w in reg["workspaces"]):
        raise ValueError(f"Workspace '{workspace_id}' not found")
    reg["active_id"] = workspace_id
    _save_registry(settings, reg)
    return get_active_workspace(settings, base_dir=base_dir)


def delete_workspace(
    settings: Settings,
    workspace_id: str,
    *,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Remove a saved workspace from the registry without touching files on disk."""
    reg = _load_registry(settings)
    before = len(reg["workspaces"])
    reg["workspaces"] = [w for w in reg["workspaces"] if str(w.get("id")) != workspace_id]
    if len(reg["workspaces"]) == before:
        raise ValueError(f"Workspace '{workspace_id}' not found")
    if reg.get("active_id") == workspace_id:
        reg["active_id"] = None
    _save_registry(settings, reg)
    return get_active_workspace(settings, base_dir=base_dir)


def add_workspace_folder(
    settings: Settings,
    folder_path: str,
    *,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Add an existing local directory/repo to the active workspace (or create one if none)."""
    root = (base_dir or BASE_DIR).resolve()
    cleaned = folder_path.strip()
    if not cleaned:
        raise ValueError("Folder path is required")
    candidate = Path(cleaned)
    resolved = (candidate if candidate.is_absolute() else (root / candidate)).resolve()
    if not resolved.is_dir():
        raise ValueError(f"Directory does not exist: {cleaned}")

    reg = _load_registry(settings)
    active_id = reg.get("active_id")
    if not active_id:
        return create_workspace(settings, name=resolved.name, paths=[str(resolved)], base_dir=root)

    for ws in reg["workspaces"]:
        if ws.get("id") != active_id:
            continue
        existing = {Path(str(f["path"])).resolve() for f in ws.get("folders", [])}
        if resolved not in existing:
            folders = list(ws.get("folders", []))
            folders.append({"id": f"f{len(folders)}", "name": resolved.name, "path": str(resolved)})
            ws["folders"] = folders
            _save_registry(settings, reg)
        break
    return get_active_workspace(settings, base_dir=root)


def get_rules_snippet(root: Path) -> dict[str, Any]:
    """Return bounded workspace rules file (AGENTS.md / .roorules / .cursorrules)."""
    rules_name = _detect_rules_file(root.resolve())
    if not rules_name:
        raise ValueError("No AGENTS.md, .roorules, or .cursorrules found in workspace")
    res = read_file_snippet(root, rules_name, max_lines=120)
    res["kind"] = "rules"
    res["label"] = f"rules:{rules_name}"
    return res


def import_code_workspace(
    settings: Settings,
    raw_text: str,
    *,
    name: str | None = None,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Validate and activate a VS Code / Antigravity .code-workspace JSON/JSONC file."""
    root = (base_dir or BASE_DIR).resolve()
    try:
        parsed = json.loads(_strip_jsonc(raw_text))
    except ValueError as exc:
        raise ValueError(f"Invalid .code-workspace JSON: {exc}") from exc
    if not isinstance(parsed, dict) or not isinstance(parsed.get("folders"), list):
        raise ValueError(".code-workspace must contain a 'folders' array")

    folders: list[dict[str, str]] = []
    for idx, entry in enumerate(parsed["folders"][:16]):
        if not isinstance(entry, dict) or not entry.get("path"):
            continue
        raw_path = Path(str(entry["path"]))
        resolved = raw_path.resolve() if raw_path.is_absolute() else (root / raw_path).resolve()
        if not resolved.is_dir():
            raise ValueError(f"Workspace folder does not exist: {entry['path']}")
        label = str(entry.get("name") or resolved.name).strip() or f"folder-{idx}"
        folders.append({"id": f"f{idx}", "name": label, "path": str(resolved)})

    if not folders:
        raise ValueError("No valid existing directories found in .code-workspace 'folders'")

    ws_name = (name or folders[0]["name"] or root.name).strip()
    if ws_name.endswith(".code-workspace"):
        ws_name = ws_name[: -len(".code-workspace")]
    ws_id = f"ws-{uuid.uuid4().hex[:8]}"
    reg = _load_registry(settings)
    reg["workspaces"].append({"id": ws_id, "name": ws_name, "imported": True, "folders": folders})
    reg["active_id"] = ws_id
    _save_registry(settings, reg)
    return get_active_workspace(settings, base_dir=root)


def reset_active_workspace(settings: Settings, *, base_dir: Path | None = None) -> dict[str, Any]:
    """Detach the active workspace and return to No Workspace (General Chat)."""
    return activate_workspace(settings, None, base_dir=base_dir)


def build_export_code_workspace(
    settings: Settings,
    worktree_items: list[dict[str, Any]],
    *,
    base_dir: Path | None = None,
) -> dict[str, Any]:
    """Build a secret-free VS Code / Antigravity .code-workspace payload."""
    active = get_active_workspace(settings, base_dir=base_dir)
    folders = [{"name": f["name"], "path": f["path"]} for f in active["folders"]]
    seen_paths = {Path(f["path"]).resolve() for f in folders}
    for wt in worktree_items:
        wt_path = str(wt.get("path") or "").strip()
        task = str(wt.get("task") or "").strip()
        if wt_path and task and Path(wt_path).resolve() not in seen_paths:
            folders.append({"name": f"worktree: {task}", "path": wt_path})
            seen_paths.add(Path(wt_path).resolve())

    return {
        "folders": folders,
        "settings": {
            "orpGateway.baseUrl": "http://127.0.0.1:4000/v1",
            "roo-cline.apiProvider": "openai",
            "roo-cline.openAiBaseUrl": "http://127.0.0.1:4000/v1",
            "roo-cline.openAiModelId": "router/coding",
            "continue.telemetryEnabled": False,
        },
    }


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
