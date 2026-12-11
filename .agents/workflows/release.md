---
description: Run release checks, bump version, update CHANGELOG.md, and tag a release.
---

# /release

1. Verify `git status` is clean and no secrets (`.env`, `logs/`, `data/`) are tracked.
2. Run full unit tests (`.\.venv\Scripts\python.exe -m pytest -v`).
3. Confirm the target semantic version tag (e.g., `v0.1.0`, `v0.2.0`).
4. Move `[Unreleased]` items in `CHANGELOG.md` under the new version heading with today's date.
5. Commit `CHANGELOG.md` (and any version bump), create the annotated git tag `git tag -a vX.Y.Z -m "Release vX.Y.Z"`, and remind the user to run `sync_models.py` weekly/monthly via PR.
