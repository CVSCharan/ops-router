# OPS Router — Context Retrieval Hub

> **Purpose:** Central context-retrieval index for **OPS Router** — a personal, cross-platform OpenRouter smart-routing gateway (`127.0.0.1:4000`) with an embedded local Web UI (`/`) and VS Code agent integration (`/v1`).

---

## 1. System Summary

- **Gateway & Embedded Web UI (`http://127.0.0.1:4000`):** FastAPI service exposing OpenAI-compatible `/v1/models` and `/v1/chat/completions` (SSE `tool_calls` streaming + `include_usage`) alongside the local Web UI (`/`, `/api/spend`, `/api/events`, `/api/profiles`).
- **VS Code + MCP Layer (`ide/`):** Ready-to-use setup for **Roo Code / Cline** (Architect → `router/plan`, Code → `router/coding`), **Continue** (`router/autocomplete`), and lean **MCPs** (Context7 + Git).
- **FinOps & Safety Guardrails (`src/db.py`, `src/loop_guard.py`):** Embedded SQLite (WAL, metadata-only) tracking 5 tables, \$15/month cap (\$10 buffer halts `reasoning`/`plan` escalations), `cached_tokens` accounting, and hash-based loop detection.
- **Model Lifecycle (`src/sync_models.py`, `src/smoke_test.py`):** Queries `GET /api/v1/models`, filters by `supported_parameters`, diffs `catalog_snapshot.json`, and gates promotions with a 4-case smoke test.

---

## 2. Documentation Map

| Document | Purpose |
| :--- | :--- |
| [../README.md](../README.md) | Quickstart (<5 min), CLI reference, Web UI, profiles, and repo layout. |
| [architecture.md](./architecture.md) | System diagram, role-based routing, `router/auto` rules, guardrails, and SQLite schema. |
| [progress.md](./progress.md) | Milestone tracker (M0–M6), checklists, and decision log. |
| [troubleshooting.md](./troubleshooting.md) | `ops-router doctor`-driven diagnostics and runtime fixes. |
| [../ide/roo-code-setup.md](../ide/roo-code-setup.md) | VS Code (Roo Code + Continue + lean MCP) configuration guide. |
| [../AGENTS.md](../AGENTS.md) | Agent rules, non-negotiables, and two-lane GitHub workflow. |
| [../CHANGELOG.md](../CHANGELOG.md) | Versioned change history across milestones. |

---

## 3. Current Status

- **Implemented & Released (`v0.2.0`+):** **M1a–M1c, M2a–M2c, M3–M7**, Web UI action controls (`doctor`, `sync-models`, `smoke-test`, `bandit`), and **Free Models (`$0` Chat Only)** discovery with agentic-tool block — **47 hermetic tests** passing, 3-OS CI + `gitleaks` verified, `agent-ok`/`needs-human` labels created.
- **Live Status:** Gateway running on `127.0.0.1:4000`; ready for your 1-week live coding test (and optional GitHub branch protection / Jules).
