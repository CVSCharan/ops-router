"""Hermes Agent status and SSE execution routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from src import db, hermes_bridge


def build_hermes_router(verify_auth: Any) -> APIRouter:
    """Create APIRouter for /api/hermes/status and /api/hermes/run."""
    router = APIRouter(dependencies=[Depends(verify_auth)])

    @router.get("/api/hermes/status")
    async def hermes_status() -> dict[str, Any]:
        """Return local Hermes Agent installation and readiness metadata."""
        return hermes_bridge.get_hermes_status()

    @router.post("/api/hermes/run")
    async def hermes_run(request: Request) -> StreamingResponse:
        """Execute an autonomous Hermes Agent run and stream output as OpenAI SSE."""
        from src import gateway

        try:
            body = await request.json()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid JSON request body") from exc
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="JSON body must be an object")

        prompt = str(body.get("prompt") or "").strip()
        if not prompt:
            raise HTTPException(status_code=400, detail="prompt is required")

        binary_path = hermes_bridge.find_hermes_binary()
        if not binary_path:
            raise HTTPException(
                status_code=503,
                detail="Hermes Agent CLI is not installed on this machine.",
            )

        model = str(body.get("model") or "router/coding").strip() or "router/coding"
        session_id = str(body.get("session_id") or "").strip() or None
        task_id = str(body.get("task_id") or "").strip() or None
        folder_id = str(body.get("folder") or "").strip() or None

        settings = gateway.settings
        try:
            cwd = hermes_bridge.resolve_hermes_cwd(
                settings,
                task_id=task_id,
                folder_id=folder_id,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        if session_id:
            db.append_chat_message(
                settings.db_path,
                session_id=session_id,
                role="user",
                content=prompt,
                meta="hermes",
                model=model,
                title=prompt[:60],
                max_sessions=settings.max_chat_sessions,
                max_messages=settings.max_messages_per_chat,
            )

        def _persist_reply(output: str) -> None:
            if not session_id or not output.strip():
                return
            db.append_chat_message(
                settings.db_path,
                session_id=session_id,
                role="assistant",
                content=output,
                meta=f"hermes · {model}",
                model=model,
                max_sessions=settings.max_chat_sessions,
                max_messages=settings.max_messages_per_chat,
            )

        env = hermes_bridge.build_hermes_env(settings, task_id=task_id)
        return StreamingResponse(
            hermes_bridge.stream_hermes_sse(
                binary_path=binary_path,
                prompt=prompt,
                model=model,
                cwd=cwd,
                env=env,
                session_id=session_id,
                on_complete=_persist_reply,
            ),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    return router
