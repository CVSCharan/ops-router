---
description: Read docs/progress.md, build one milestone on a feature branch, verify checks, and update progress.
---

# /build-phase

1. Read `docs/progress.md` and `docs/architecture.md` to identify the next `PENDING` or `IN PROGRESS` milestone (M1–M4).
2. Confirm you are on a short-lived `feat/m<N>-...` branch (or create one from `main` before editing code).
3. Implement **only** the current milestone's checklist items, following `AGENTS.md` and `.agents/rules/`.
4. Run unit tests (`.\.venv\Scripts\python.exe -m pytest -v`) and verify zero secret leaks.
5. Update `docs/progress.md` checkboxes and Decision Log, then summarize what passed and what is ready for review/merge.
