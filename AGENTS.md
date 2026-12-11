# AGENTS.md — ORP Gateway

## Project Goal
**ORP Gateway** is a small, self-hosted, cross-platform OpenAI-compatible gateway (`http://127.0.0.1:4000/v1`) that routes coding requests from **VS Code (Roo Code + Continue)** to the right **OpenRouter** model, enforces a **\$15/month** budget, prevents retry loops, and logs spend.
Target quickstart on Windows, macOS, or Linux: `git clone` → `uv sync` → `uv run orp-gateway init` → `uv run orp-gateway serve` (under 5 minutes).

## Tool Split
- **Antigravity IDE agent:** Builds and maintains this repository (uses its own Gemini quota).
- **VS Code + Roo Code + Continue:** Daily Cursor-style editor pointing at `http://127.0.0.1:4000/v1`.

## Explicitly Out of Scope
- Building a custom IDE, desktop app, multi-user auth, or cloud hosting. (An embedded local single-user Web UI on `127.0.0.1:4000/` is included in M6.)

## Non-Negotiables
1. **Local-only security:** Bind strictly to `127.0.0.1:4000`, require `GATEWAY_API_KEY` Bearer auth, and **never commit secrets** (`.env`, `logs/`, `data/`, `*.db` stay in `.gitignore`).
2. **Cross-platform portability:** No platform-only scripts (`.ps1`/`.sh`/Makefile). Use the `orp-gateway` Python CLI, `uv`, `pathlib` for all paths, UTF-8 everywhere, LF line endings (`.gitattributes`/`.editorconfig`), and OS-appropriate data/log paths. Every feature must pass the CI matrix (Windows, macOS, Ubuntu).
3. **Accuracy-first routing:** Never route `coding` or `plan` to weak/tiny models, and never fall back to them. Reserve `fast`/`free` for zero-risk utility tasks.
4. **Transparent streaming:** Stream SSE `tool_calls` without buffering (`stream_options: {"include_usage": true}`) and normalize unsupported parameters per provider.
5. **Budget & data guardrails:** Hard monthly cap **\$15/month** (soft alert at **\$10**, last **\$5** reserved as a buffer that halts `reasoning`/`plan` escalations cleanly). Enforce via embedded SQLite (`budget_state`, WAL mode) before every upstream call—no Postgres, Redis, vector DB, or semantic cache. Log metadata only; debug body capture is opt-in with automatic expiry.
6. **Loop prevention:** Hash the last 3 tool calls / edit diffs per session; escalate once to `router/reasoning` or halt cleanly on repeat.

## Milestones (Build One at a Time)
- **M1:** Cross-platform package (`pyproject.toml`, `uv.lock`, `orp-gateway` CLI: `init`, `serve`, `doctor`), `config/profiles.yaml`, `/health`, `/v1/models`, `/v1/chat/completions`, devcontainer, optional `Dockerfile` (`127.0.0.1` only), and 3-OS CI matrix.
- **M2:** SQLite FinOps telemetry (5 tables, metadata-only), prompt caching, reliability-first fallbacks, `router/auto` heuristic, hash-based loop guard, and `orp-gateway spend`.
- **M3:** `orp-gateway sync-models` discovery + diff report + 4-case `orp-gateway smoke-test` gate (`tool_call`, `diff_edit`, `json_mode`, `reasoning`).
- **M4:** VS Code IDE config kit (Roo Code + Continue + lean MCPs + `.clineignore`/`.rooignore`), `orp-gateway service install` autostart, clean-machine 3-OS acceptance check, and 1-week real-world test.
- **M5:** GitHub remote workflow (`.github/` templates, labels, branch protection, `CODEOWNERS`, Dependabot, Jules setup, `orp-gateway update` tagged-release pulls).
- **M6:** Embedded local Web UI (`http://127.0.0.1:4000/`, `web/` built to `src/ui/dist/`, `shadcn/ui` + React + Tailwind v4) sharing the same gateway and SQLite store as VS Code.
- **M7:** Pure-Python UCB1 outcome-feedback scorer (`src/bandit.py`, `orp-gateway rank`, `/api/bandit`) and external harness integration (`ide/hermes-agent-setup.md`).
- **M8:** 14-day Daily FinOps Analytics + Telegram Digest (`orp-gateway digest`, `/api/analytics/daily`) and ParaDev-style Parallel Git Worktree Orchestrator (`src/worktrees.py`, `orp-gateway worktree`, `/api/worktrees*`) with test-gated merge.
- **M9 (`v0.4.0`–`v0.5.0`):** Penny-accurate Request Spend Ledger (`generation_id`, USD/INR, CSV/JSON export, 60d prune), bounded Multi-Chat, **Master Brain** categorized catalog & Top-5 ranker (`src/master_brain.py`, `orp-gateway brain`), and Parallel Multi-Stream + In-App Notification Center.

## Maintenance & Git Rules
- **Local runtime only:** Do not deploy to a public server. Run locally via `uv run orp-gateway serve` (or `orp-gateway service install`).
- **Branching:** `main` is always working. Build each milestone on a short-lived `feat/m<N>-...` branch and merge after acceptance checks pass.
- **Releases & Rollback:** Tag working milestones as `v0.1.0`, `v0.2.0`, etc., and update `CHANGELOG.md`. If an update breaks your editor, `git checkout <last-tag>` and restart.
- **Model updates via Git:** Run `orp-gateway sync-models` weekly/monthly, review the `config/profiles.yaml` diff in a PR, run `orp-gateway smoke-test`, and merge only after it passes.
- **CI:** Keep GitHub Actions free-tier (3-OS Python matrix + `web-build` + `secret-scan`—no live model calls in CI).

## Remote Work (Two-Lane GitHub Flow)
- **Lane A (Desk):** VS Code + Roo Code + Continue → `127.0.0.1:4000/v1` (OpenRouter \$15/month cap).
- **Lane B (On the Move):** Phone → GitHub Issue (`agent-ok`) → Cloud Agent (Jules default) → CI → Manual PR review & merge.
- **Safety Rules:** Cloud agents (**Jules** default for Lane B; Copilot/Claude Code as fallbacks) never receive `OPENROUTER_API_KEY` or real secrets; all tests mock network calls. Never auto-merge PRs. Keep remote issues scoped to one small milestone slice. `orp-gateway` (`serve` / `update`) pulls only verified **tagged releases** (`v0.x.0`).

## Context Docs
- [docs/user-guide.md](./docs/user-guide.md)
- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/progress.md](./docs/progress.md)
- [docs/troubleshooting.md](./docs/troubleshooting.md)
- [CHANGELOG.md](./CHANGELOG.md)
- [CONTRIBUTING.md](./CONTRIBUTING.md)
- [SECURITY.md](./SECURITY.md)
- [LICENSE](./LICENSE)
