"""Workspace (.code-workspace), read-only context, and git worktree API routes."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response

from src import context_tools, worktrees


def build_workspace_router(verify_auth: Any) -> APIRouter:
    """Create APIRouter for /api/workspace*, /api/context/*, and /api/worktrees*."""
    router = APIRouter(dependencies=[Depends(verify_auth)])

    def _ctx_kwargs() -> dict[str, Any]:
        from src import gateway

        runner = getattr(gateway.app.state, "context_runner", None)
        return {"runner": runner} if runner is not None else {}

    def _wt_kwargs() -> dict[str, Any]:
        from src import gateway

        runner = getattr(gateway.app.state, "worktree_runner", None)
        return {"runner": runner} if runner is not None else {}

    @router.get("/api/workspace")
    def api_get_workspace() -> dict[str, Any]:
        """Return active workspace folders and detected .code-workspace files."""
        from src import gateway

        return context_tools.get_active_workspace(gateway.settings, base_dir=gateway.BASE_DIR)

    @router.post("/api/workspace/import")
    async def api_import_workspace(request: Request) -> dict[str, Any]:
        """Import a VS Code / Antigravity .code-workspace file from content or repo filename."""
        from src import gateway

        body = await request.json()
        filename = str(body.get("filename") or "").strip()
        content = str(body.get("content") or "")
        name = str(body.get("name") or "").strip() or None
        if filename:
            candidate = (gateway.BASE_DIR / filename).resolve()
            if not candidate.is_relative_to(gateway.BASE_DIR.resolve()) or not candidate.is_file():
                raise HTTPException(status_code=400, detail=f"Workspace file not found: {filename}")
            content = candidate.read_text(encoding="utf-8", errors="replace")
            if not name:
                name = candidate.stem
        if not content.strip():
            raise HTTPException(
                status_code=400, detail="Provide .code-workspace content or filename"
            )
        try:
            return context_tools.import_code_workspace(
                gateway.settings,
                content,
                name=name,
                base_dir=gateway.BASE_DIR,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.delete("/api/workspace")
    def api_reset_workspace() -> dict[str, Any]:
        """Detach active workspace and return to No Workspace (General Chat)."""
        from src import gateway

        return context_tools.reset_active_workspace(gateway.settings, base_dir=gateway.BASE_DIR)

    @router.post("/api/workspaces")
    async def api_create_workspace(request: Request) -> dict[str, Any]:
        """Create and activate a named workspace from one or more local directories."""
        from src import gateway

        body = await request.json()
        name = str(body.get("name") or "").strip()
        raw_paths = body.get("paths")
        if isinstance(raw_paths, list):
            paths = [str(p) for p in raw_paths]
        else:
            single = str(body.get("path") or "").strip()
            paths = [single] if single else []
        try:
            return context_tools.create_workspace(
                gateway.settings,
                name=name,
                paths=paths,
                base_dir=gateway.BASE_DIR,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.post("/api/workspaces/{workspace_id}/activate")
    def api_activate_workspace(workspace_id: str) -> dict[str, Any]:
        """Switch active workspace or detach ('none') to No Workspace."""
        from src import gateway

        try:
            return context_tools.activate_workspace(
                gateway.settings,
                None if workspace_id == "none" else workspace_id,
                base_dir=gateway.BASE_DIR,
            )
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.delete("/api/workspaces/{workspace_id}")
    def api_delete_workspace(workspace_id: str) -> dict[str, Any]:
        """Remove a saved workspace from the registry without deleting disk files."""
        from src import gateway

        try:
            return context_tools.delete_workspace(
                gateway.settings, workspace_id, base_dir=gateway.BASE_DIR
            )
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.post("/api/workspace/folders")
    async def api_add_workspace_folder(request: Request) -> dict[str, Any]:
        """Add an existing local directory/repo to the active multi-root workspace."""
        from src import gateway

        body = await request.json()
        folder_path = str(body.get("path") or "")
        try:
            return context_tools.add_workspace_folder(
                gateway.settings, folder_path, base_dir=gateway.BASE_DIR
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.get("/api/workspace/export")
    def api_export_workspace() -> Response:
        """Export a secret-free .code-workspace JSON for VS Code or Antigravity."""
        from src import gateway

        wt_items = worktrees.list_worktrees(repo_root=gateway.BASE_DIR)
        payload = context_tools.build_export_code_workspace(
            gateway.settings, wt_items, base_dir=gateway.BASE_DIR
        )
        ws_name = context_tools.get_active_workspace(gateway.settings, base_dir=gateway.BASE_DIR)[
            "name"
        ]
        safe_name = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in ws_name) or "orp"
        return Response(
            content=json.dumps(payload, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.code-workspace"'},
        )

    @router.get("/api/context/files")
    def api_context_files(
        q: str = "",
        task: str | None = None,
        folder: str | None = None,
        limit: int = 50,
    ) -> dict[str, Any]:
        """List git-tracked non-sensitive workspace files for Chat context attachment."""
        from src import gateway

        try:
            root = context_tools.resolve_context_root(
                gateway.BASE_DIR,
                task=task,
                folder_id=folder,
                settings=gateway.settings,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        files = context_tools.list_repo_files(root, query=q, limit=limit, **_ctx_kwargs())
        return {"files": files, "task": task, "folder": folder}

    @router.get("/api/context/snippet")
    def api_context_snippet(
        kind: str,
        path: str | None = None,
        task: str | None = None,
        folder: str | None = None,
    ) -> dict[str, Any]:
        """Return a bounded read-only file, git diff, or GitHub PR/issue snippet."""
        from src import gateway

        try:
            root = context_tools.resolve_context_root(
                gateway.BASE_DIR,
                task=task,
                folder_id=folder,
                settings=gateway.settings,
            )
            if kind == "file":
                return context_tools.read_file_snippet(root, path or "")
            if kind == "diff":
                return context_tools.get_git_diff_snippet(root, **_ctx_kwargs())
            if kind == "github":
                return context_tools.get_github_summary(root, **_ctx_kwargs())
            if kind == "rules":
                return context_tools.get_rules_snippet(root)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        raise HTTPException(
            status_code=400, detail="kind must be 'file', 'diff', 'github', or 'rules'"
        )

    @router.get("/api/worktrees")
    def api_list_worktrees() -> dict[str, Any]:
        """List ParaDev-style isolated git worktrees with per-task FinOps spend."""
        from src import gateway

        items = worktrees.list_worktrees(
            repo_root=gateway.BASE_DIR,
            db_path=gateway.settings.db_path,
            **_wt_kwargs(),
        )
        return {"worktrees": items}

    @router.post("/api/worktrees")
    async def api_create_worktree(request: Request) -> dict[str, Any]:
        """Create an isolated git worktree + branch for a parallel coding task."""
        from src import gateway

        body = await request.json()
        task = str(body.get("task", "")).strip()
        base = str(body.get("base", "main")).strip() or "main"
        try:
            info = worktrees.create_worktree(
                task,
                repo_root=gateway.BASE_DIR,
                base_branch=base,
                **_wt_kwargs(),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return info

    @router.get("/api/worktrees/{task}/diff")
    def api_diff_worktree(task: str, base: str = "main") -> dict[str, str]:
        """Return git diff --stat and unified diff for a task worktree."""
        from src import gateway

        try:
            return worktrees.diff_worktree(
                task,
                repo_root=gateway.BASE_DIR,
                base_branch=base,
                **_wt_kwargs(),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.post("/api/worktrees/{task}/merge")
    def api_merge_worktree(task: str, base: str = "main") -> dict[str, Any]:
        """Run pytest inside the worktree and fast-forward/merge into base if green."""
        from src import gateway

        try:
            ok, detail = worktrees.merge_worktree(
                task,
                repo_root=gateway.BASE_DIR,
                base_branch=base,
                **_wt_kwargs(),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": ok, "detail": detail}

    @router.delete("/api/worktrees/{task}")
    def api_remove_worktree(task: str) -> dict[str, Any]:
        """Remove an isolated task worktree and its branch."""
        from src import gateway

        try:
            ok, detail = worktrees.remove_worktree(
                task,
                repo_root=gateway.BASE_DIR,
                **_wt_kwargs(),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"ok": ok, "detail": detail}

    return router
