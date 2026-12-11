# Changelog

All notable changes to **OPS Router** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.0] - 2026-12-11

### Added
- **Pro `shadcn/ui` Web Cockpit (`web/` → `src/ui/dist/`):** Rebuilt the Web UI with `Vite + React + TypeScript + Tailwind CSS v4 + shadcn/ui` primitives (collapsible sidebar, `Ctrl+K` command palette, Dark/Light Zinc theme toggle, Markdown chat with starter cards, 14-day FinOps chart, Smoke Gate, Guard & IDE, and Parallel Workspaces) served directly by FastAPI on `127.0.0.1:4000`.
- **Visual User Guide ([docs/user-guide.md](./docs/user-guide.md)):** End-to-end guide with Mermaid architecture, profile-selection, and guardrail diagrams.
- **M8:** 14-day Daily FinOps Analytics (`db.get_daily_analytics`, `GET /api/analytics/daily`, SVG bar chart in Web UI), Daily Telegram Digest (`ops-router digest [--send]`, `POST /api/actions/daily-digest`), and ParaDev-style Parallel Git Worktree Orchestrator (`src/worktrees.py`, `ops-router worktree`, `/api/worktrees*`, Web UI **Parallel Workspaces** tab with test-gated merge).
- `GET /api/free-models` endpoint + Web UI **Free Models (\$0 Chat Only)** selector & table, with strict HTTP `400` block on agentic `tools` workflows using `:free` models.
- Live OpenRouter `/api/v1/key` billing reconciliation (`ops-router spend --live`, `GET /api/spend?live=true`, Web UI **Sync OpenRouter Balance** button).
- One-way deduplicated Telegram alerts (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`, `alert_events` table, `POST /api/actions/test-telegram`) for \$10 soft alert, \$15 hard cap, and loop halts.
- SQLite `PRAGMA busy_timeout=5000` and `try/finally` SSE stream telemetry recording on client disconnects.

### Maintenance Chores
- **Weekly/Monthly:** Run `ops-router sync-models`, review `config/profiles.yaml` diff, run `ops-router smoke-test` on any new primary/fallback models, and merge via PR.

## [0.2.0] - 2026-12-11

### Added
- Web UI action controls (`GET /api/doctor`, `POST /api/actions/sync-models`, `POST /api/actions/smoke-test`, and live UCB1 Bandit rankings table in `src/ui/index.html`).
- **M1c:** Reproducible `.devcontainer/devcontainer.json`, `.dockerignore`, non-root `Dockerfile`, and `compose.yaml` bound strictly to `127.0.0.1:4000:4000`.

### Fixed & Improved
- Streaming (`stream: true`) `502`/`503`/`504` fallback retry to `fallbacks[0]` with SQLite `fallback_used=1` tracking.
- Safe non-JSON upstream error handling (`_safe_json_error`) preventing crashes on HTML error pages.
- Shared `httpx.AsyncClient` connection pooling via FastAPI `lifespan` and `X-Request-Id` response headers.

## [0.1.0] - 2026-12-11

### Added
- **M1a:** Gateway core (`src/gateway.py`, `src/config.py`, `config/profiles.yaml`), static per-profile parameter normalization, hermetic `tests/conftest.py` socket guard, and mocked SSE `tool_calls` + `include_usage` tests.
- **M7:** Pure-Python UCB1 outcome-feedback scorer (`src/bandit.py`), `ops-router rank` CLI, `GET /api/bandit`, and `ide/hermes-agent-setup.md`.
- **M6:** Embedded local Web UI (`http://127.0.0.1:4000/`, `src/ui/index.html`) with SSE Chat Playground, FinOps spend gauge, profile/smoke-run viewer, IDE connect snippets, and authenticated `/api/spend`, `/api/events`, `/api/profiles` endpoints.
- **M5:** GitHub remote workflow templates (`.github/ISSUE_TEMPLATE/agent-task.yml`, `.github/pull_request_template.md`, `CODEOWNERS`, `dependabot.yml`) and `ops-router update` tagged-release updater with test-gated rollback (`src/update.py`).
- **M4:** VS Code IDE + lean MCP config kit (`ide/`), cross-platform `ops-router service install|uninstall` (`src/service.py`), and `docs/troubleshooting.md`.
- **M3:** Model discovery & diff pipeline (`src/sync_models.py`, `ops-router sync-models`) with `supported_parameters` filtering, `docs/model-updates.md` report, safe `--apply`, and 4-case `ops-router smoke-test` promotion gate (`src/smoke_test.py`, SQLite `smoke_runs`).
- **M2c:** Ephemeral `cache_control` prompt-caching injection for `plan`/`coding`/`reasoning` system messages, OpenRouter `route: "fallback"` + transient `502`/`503`/`504` gateway retry, and non-free fallback invariants.
- **M2b:** Zero-cost `router/auto` heuristic (`src/router.py`) and hash-based loop guard (`src/loop_guard.py`) with `loop_events` SQLite logging, one-time `router/reasoning` escalation, and budget-aware halt.
- **M2a:** Embedded SQLite (WAL mode) FinOps store (`src/db.py`) with 5 tables, metadata-only request logging, `cached_tokens` accounting, `X-Ops-*` request tagging, pre-request `budget_state` enforcement (\$10 escalation buffer / \$15 hard cap), and `ops-router spend` CLI.
- **M1b:** `pyproject.toml` (Python `>=3.11`), `uv.lock`, `.python-version` (`3.13`), cross-platform `ops-router` CLI (`init`, `serve`, `doctor`), `platformdirs` data/log paths, `.gitattributes`, `.editorconfig`, `.pre-commit-config.yaml` (`ruff` `0.17.7` + `gitleaks`), and 3-OS GitHub Actions CI matrix + `secret-scan`.
- Project documentation (`README.md`, `docs/README.md`, `docs/architecture.md`, `docs/progress.md`) and Antigravity rules/workflows (`AGENTS.md`, `.agents/`).

### Maintenance Chores
- **Weekly/Monthly:** Run `ops-router sync-models`, review `config/profiles.yaml` diff, run `ops-router smoke-test` on any new primary/fallback models, and merge via PR.
