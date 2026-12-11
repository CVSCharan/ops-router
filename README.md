# ORP Gateway

**ORP (OpenRouter Platform) Gateway** is a lightweight, cross-platform OpenAI-compatible local gateway (`http://127.0.0.1:4000/v1`) with an **embedded local Web UI** (`http://127.0.0.1:4000/`) for personal AI coding in VS Code (**Roo Code** + **Continue**) and direct browser chat, backed by **OpenRouter**.

---

## Quickstart (< 5 Minutes)

Requires [`git`](https://git-scm.com/) and [`uv`](https://docs.astral.sh/uv/getting-started/installation/) (Python 3.11+, pinned to `3.13` in `.python-version`).

```bash
git clone https://github.com/CVSCharan/orp-gateway.git && cd orp-gateway
uv sync --locked
uv run orp-gateway init
uv run orp-gateway serve
```

- **Dedicated Web UI:** Open `http://127.0.0.1:4000/` and paste your `GATEWAY_API_KEY` from `.env` (includes Multi-Chat Playground with Markdown/JSON export, **Model Brain** categorized Top-5 ranker + **Best Free Models (`$0`)**, FinOps Spend + **Request Spend Ledger** with `$ USD` / `₹ INR` & CSV/JSON export, 14-day Daily Analytics chart, OpenRouter Balance Sync & Telegram Digest, Doctor, Sync Catalog, Smoke Gate, UCB1 Bandit rankings, and **Parallel Workspaces**).
- **VS Code Setup:** Point Roo Code / Continue to `http://127.0.0.1:4000/v1` (see [ide/roo-code-setup.md](./ide/roo-code-setup.md)).
- **Health Check:** Run `uv run orp-gateway doctor` (add `--network` to test OpenRouter reachability).

---

## CLI Commands

| Command | Status | Description |
| :--- | :--- | :--- |
| `orp-gateway init` | Ready | Creates `.env` from `.env.example`, generates `GATEWAY_API_KEY`, initializes SQLite & data/log dirs. |
| `orp-gateway serve` | Ready | Starts the local gateway & Web UI strictly on loopback (`127.0.0.1` or `::1` only). |
| `orp-gateway doctor` | Ready | Checks Python `>=3.11`, `.env`, port availability, and writable dirs (`--network` for OpenRouter check). |
| `orp-gateway spend` | Ready | Summarizes SQLite monthly spend, cached-token savings, and role/model breakdowns. |
| `orp-gateway sync-models` | Ready | Checks `GET /api/v1/models` for new releases, price drops, and deprecations (`--apply` for `:free`). |
| `orp-gateway smoke-test` | Ready | Runs 4-case validation (`tool_call`, `diff_edit`, `json_mode`, `reasoning`) before promoting models. |
| `orp-gateway service` | Ready | Installs/uninstalls native OS autostart (`install [--dry-run]`, `uninstall`). |
| `orp-gateway update` | Ready | Pulls latest verified release tag (`v*`), runs `pytest`, and rolls back on failure. |
| `orp-gateway rank` | Ready | Displays UCB1 outcome-feedback rankings per role from SQLite telemetry. |
| `orp-gateway digest` | Ready | Prints daily FinOps analytics digest (`--send` pushes to Telegram). |
| `orp-gateway worktree` | Ready | Manages ParaDev-style isolated `.worktrees/` (`create`, `list`, `diff`, `merge`, `remove`). |
| `orp-gateway brain` | Ready | Runs Master Brain categorized catalog & Top-5 ranking (`--refresh`, `--category`). |

---

## Virtual Model Profiles (`config/profiles.yaml`)

| Profile | Purpose |
| :--- | :--- |
| `router/autocomplete` | Fast inline tab-autocomplete (FIM) for Continue |
| `router/fast` | Zero-risk utility tasks (summaries, commit messages, formatting, Q&A) |
| `router/plan` | Architect / Planning mode (Roo Code Architect) |
| `router/coding` | Multi-file code edits & tool calls (Roo Code Code mode) |
| `router/reasoning` | Deep debugging & loop-escalation tier (strictly capped) |
| `router/free` | Zero-cost sandbox (`openrouter/free`) |
| `router/auto` | Zero-cost heuristic router delegating to `autocomplete`, `fast`, `plan`, or `coding` |

---

## Security & Budget Guardrails
- **Loopback only:** Gateway binds strictly to `127.0.0.1:4000` (refuses `0.0.0.0`) and requires `GATEWAY_API_KEY` Bearer auth on `/v1/*` and `/api/*`.
- **Budget caps:** \$15/month OpenRouter hard cap (\$10 buffer halts `reasoning`/`plan` escalations) + per-profile `max_tokens` ceilings.
- **No secrets in git:** `.env`, `logs/`, `data/`, and `*.db` are git-ignored and guarded by `gitleaks` in pre-commit and CI.

---

## Repository Structure

```text
orp-gateway/
├── src/
│   ├── gateway.py          # FastAPI proxy (/v1/*), SSE streaming, /api/*, and Web UI (/)
│   ├── cli.py              # Cross-platform orp-gateway CLI
│   ├── config.py           # Settings, platformdirs paths, profiles.yaml loader
│   ├── db.py               # Embedded SQLite (WAL) FinOps & telemetry store
│   ├── alerts.py           # Live OpenRouter /api/v1/key sync, Telegram alerts & daily digest
│   ├── bandit.py           # Pure-Python UCB1 outcome-feedback model ranker
│   ├── router.py           # Zero-cost router/auto heuristic classifier
│   ├── loop_guard.py       # Hash-based 3-repeat loop detector
│   ├── sync_models.py      # OpenRouter catalog diff & docs/model-updates.md generator
│   ├── smoke_test.py       # 4-case model promotion gate
│   ├── service.py          # Windows/macOS/Linux autostart generator
│   ├── update.py           # Tagged-release updater with test rollback
│   ├── worktrees.py        # ParaDev-style isolated git worktree orchestrator
│   ├── master_brain.py     # Categorized catalog, USD/INR pricing & Top-5 Master Brain ranker
│   └── ui/dist/            # Compiled shadcn/ui + React static bundle served at /
├── web/                    # Vite + React + TypeScript + Tailwind v4 + shadcn/ui source
├── config/profiles.yaml    # Virtual model profiles & static param allow/deny lists
├── ide/                    # Roo Code, Continue, lean MCP, .rooignore, AGENTS.template.md
├── docs/                   # Context hub, architecture, progress tracker, troubleshooting
├── tests/                  # Hermetic pytest suite (57 tests, external sockets blocked)
├── Dockerfile / compose.yaml # Optional container runtime (127.0.0.1:4000:4000 only)
└── .github/                # 3-OS Python CI + web-build + gitleaks, templates, CODEOWNERS
```

---

## Documentation
- [docs/user-guide.md](./docs/user-guide.md) — **Start here:** visual end-to-end user guide (diagrams, Web UI, VS Code, guardrails, daily routine)
- [docs/README.md](./docs/README.md) — Context-retrieval hub & status summary
- [docs/architecture.md](./docs/architecture.md) — System architecture, routing policy, and SQLite data model
- [docs/progress.md](./docs/progress.md) — Implementation milestones (M0–M8) & decision log
- [docs/troubleshooting.md](./docs/troubleshooting.md) — `orp-gateway doctor` & runtime troubleshooting guide
- [ide/roo-code-setup.md](./ide/roo-code-setup.md) — VS Code (Roo Code + Continue + MCP) setup kit
- [ide/hermes-agent-setup.md](./ide/hermes-agent-setup.md) — Hermes Agent autonomous harness integration
- [CHANGELOG.md](./CHANGELOG.md) — Release & change history
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Contributor workflow & CI requirements
- [SECURITY.md](./SECURITY.md) — Security model & private vulnerability reporting
- [LICENSE](./LICENSE) — MIT License
