---
trigger: model_decision
description: Cross-platform portability rules for Python CLI, filesystem paths, line endings, containers, and 3-OS CI.
---

# Cross-Platform Portability — ORP Gateway

- No OS-specific scripts (`.ps1`, `.sh`, `Makefile`). Expose all operations via the `orp-gateway` Python CLI.
- Manage Python and dependencies with `uv` (`pyproject.toml`, `uv.lock`, `.python-version`).
- Use `pathlib.Path` for all paths, `encoding="utf-8"` for all file I/O, LF line endings (`.gitattributes`, `.editorconfig`), and OS-appropriate data/log directories.
- Every feature must pass the 3-OS CI matrix (Windows, macOS, Ubuntu) with zero live API calls.
