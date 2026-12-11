## Summary
- What changed and why:

## Verification Checklist
- [ ] `uv run ruff check .` and `uv run ruff format --check .` pass
- [ ] `uv run pytest -v --tb=short` passes (100% hermetic, zero live network calls)
- [ ] No secrets (`.env`, `logs/`, `data/`, `*.db`) committed
- [ ] `docs/progress.md` and `CHANGELOG.md` updated if applicable
- [ ] Acceptance criteria met
