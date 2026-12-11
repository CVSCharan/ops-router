# ORP Gateway — Context Retrieval Hub

> **Purpose:** Central context-retrieval index for **ORP Gateway** — a personal, cross-platform OpenRouter smart-routing gateway (`127.0.0.1:4000`) with an embedded local Web UI (`/`) and VS Code agent integration (`/v1`).

---

## 1. System Summary

- **Gateway & Embedded Web UI (`http://127.0.0.1:4000`):** FastAPI service exposing OpenAI-compatible `/v1/models` and `/v1/chat/completions` (SSE `tool_calls` streaming + `include_usage`) alongside the local Web UI (`/`, `/api/spend`, `/api/analytics/daily`, `/api/events`, `/api/profiles`, `/api/bandit`, `/api/worktrees`).
- **VS Code + MCP + Harness Layer (`ide/`):** Ready-to-use setup for **Roo Code / Cline** (Architect → `router/plan`, Code → `router/coding`), **Continue** (`router/autocomplete`), lean **MCPs** (Context7 + Git), and `NousResearch/hermes-agent`.
- **FinOps, Billing Alerts & Safety Guardrails (`src/db.py`, `src/alerts.py`, `src/loop_guard.py`):** Embedded SQLite (WAL, `PRAGMA busy_timeout=5000`, metadata-only) tracking 7 tables (`requests`, `loop_events`, `budget_state`, `catalog_snapshots`, `profile_history`, `smoke_runs`, `alert_events`), \$15/month cap (\$10 buffer), live OpenRouter `/api/v1/key` sync, one-way Telegram alerts/daily digest, and hash-based loop detection.
- **Parallel Worktrees & Model Lifecycle (`src/worktrees.py`, `src/sync_models.py`, `src/smoke_test.py`, `src/bandit.py`):** ParaDev-style `.worktrees/<task>` isolation with test-gated merge, OpenRouter catalog diffing (`GET /api/v1/models`), 4-case smoke-test promotion gate, and UCB1 outcome ranking.

---

## 2. Documentation Map

| Document | Purpose |
| :--- | :--- |
| [../README.md](../README.md) | Quickstart (<5 min), CLI reference, Web UI, profiles, and repo layout. |
| [user-guide.md](./user-guide.md) | Visual end-to-end user guide (architecture diagrams, Web UI, VS Code, guardrails, daily routine). |
| [architecture.md](./architecture.md) | System diagram, role-based routing, `router/auto` rules, guardrails, and SQLite schema. |
| [progress.md](./progress.md) | Milestone tracker (M0–M8), checklists, and decision log. |
| [troubleshooting.md](./troubleshooting.md) | `orp-gateway doctor`-driven diagnostics and runtime fixes. |
| [../ide/roo-code-setup.md](../ide/roo-code-setup.md) | VS Code (Roo Code + Continue + lean MCP) configuration guide. |
| [../ide/hermes-agent-setup.md](../ide/hermes-agent-setup.md) | Hermes Agent external harness integration guide. |
| [../AGENTS.md](../AGENTS.md) | Agent rules, non-negotiables, and two-lane GitHub workflow. |
| [../CHANGELOG.md](../CHANGELOG.md) | Versioned change history across milestones. |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | Contributor workflow, CI gates, and hermetic test guidelines. |
| [../SECURITY.md](../SECURITY.md) | Loopback-only security model and private vulnerability reporting. |
| [../LICENSE](../LICENSE) | MIT License. |

---

## 3. Current Status

- **Implemented (`v0.3.0` on `main`):** **M1a–M1c, M2a–M2c, M3–M8**, visual user guide ([user-guide.md](./user-guide.md)), and the **`shadcn/ui` + React + Tailwind v4** cockpit (`web/` → `src/ui/dist/`) with Dark/Light theme, `Ctrl+K` command palette, Markdown chat, 14-day Daily Analytics, OpenRouter `/api/v1/key` sync, Telegram alerts/digest, and ParaDev-style `.worktrees/` orchestrator.
- **Verification:** **53 hermetic tests** passing (`pytest`), `ruff` clean, `web-build` + 3-OS CI (`ubuntu-latest`, `macos-latest`, `windows-latest`) + `gitleaks` verified green, and `main` branch protection enabled on GitHub.
- **Live Status:** Gateway & Web UI running on `127.0.0.1:4000`; ready for your 1-week live coding test (and optional GitHub branch protection / Jules).
