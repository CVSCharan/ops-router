# Changelog

All notable changes to **9X Ops Router** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Project documentation (`docs/README.md`, `docs/architecture.md`, `docs/progress.md`).
- Antigravity handoff & release rules (`AGENTS.md`, `.agents/rules/`, `.agents/workflows/`).
- Phase 1 / M1 gateway scaffold (`src/gateway.py`, `src/config.py`, `config/profiles.yaml`, `tests/test_gateway.py`).

### Maintenance Chores
- **Weekly/Monthly:** Run `sync_models.py`, review `config/profiles.yaml` diff, run the 4-case smoke test on any new primary/fallback models, and merge.
