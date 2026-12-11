---
trigger: glob
globs: "**/*.py"
---

# Python Style & Testing Rules

- Target Python 3.11+ managed via `uv` (`pyproject.toml` + `uv.lock`). Use `from __future__ import annotations` and explicit type hints.
- Use `pathlib.Path` for all filesystem paths and explicit `encoding="utf-8"` for file I/O. Never shell out to OS-specific commands.
- Use `httpx.AsyncClient` for upstream OpenRouter calls and FastAPI `StreamingResponse` for SSE.
- Keep functions small, single-purpose, and well-documented with concise docstrings.
- Unit tests (`tests/`) must mock or avoid live OpenRouter network calls so the 3-OS CI matrix stays free and deterministic.
