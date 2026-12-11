# OPS Router

**OPS (OpenRouter System) Router** is a lightweight, cross-platform OpenAI-compatible local gateway (`http://127.0.0.1:4000/v1`) with an **embedded local Web UI** (`http://127.0.0.1:4000/`) for personal AI coding in VS Code (**Roo Code** + **Continue**) and direct browser chat, backed by **OpenRouter**.

---

## Quickstart (< 5 Minutes)

Requires [`git`](https://git-scm.com/) and [`uv`](https://docs.astral.sh/uv/getting-started/installation/) (Python 3.11+, pinned to `3.13` in `.python-version`).

```bash
git clone https://github.com/CVSCharan/ops-router.git && cd ops-router
uv sync --locked
uv run ops-router init
uv run ops-router serve
```

Check your local environment anytime (add `--network` to test OpenRouter reachability):

```bash
uv run ops-router doctor
```

---

## CLI Commands

| Command | Status | Description |
| :--- | :--- | :--- |
| `ops-router init` | Ready | Creates `.env` from `.env.example`, generates `GATEWAY_API_KEY`, initializes OS-appropriate data/log dirs. |
| `ops-router serve` | Ready | Starts the local gateway strictly on loopback (`127.0.0.1` or `::1` only). |
| `ops-router doctor` | Ready | Checks Python `>=3.11`, `.env`, port availability, and writable dirs (`--network` for OpenRouter check). |
| `ops-router spend` | Planned (M2) | Summarizes SQLite token, cache-hit, and cost telemetry. |
| `ops-router sync-models` | Ready | Checks `GET /api/v1/models` for new releases, price drops, and deprecations. |
| `ops-router smoke-test` | Ready | Runs 4-case validation (`tool_call`, `diff_edit`, `json_mode`, `reasoning`) before promoting models. |
| `ops-router service` | Ready | Installs/uninstalls native OS autostart (`install [--dry-run]`, `uninstall`). |
| `ops-router update` | Ready | Pulls latest verified release tag (`v*`), runs `pytest`, and rolls back on failure. |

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
| `router/auto` | Heuristic router (M2) delegating to `fast`, `coding`, or `reasoning` |

---

## Security & Budget Guardrails
- **Loopback only:** Gateway binds strictly to `127.0.0.1:4000` (refuses `0.0.0.0`) and requires `GATEWAY_API_KEY` Bearer auth on `/v1/*`.
- **Budget caps:** \$15/month OpenRouter hard cap (\$10 soft alert, \$5 buffer) + per-profile `max_tokens` ceilings.
- **No secrets in git:** `.env`, `logs/`, `data/`, and `*.db` are git-ignored and guarded by `gitleaks` in pre-commit and CI.

---

## Documentation
- [docs/README.md](./docs/README.md) — Project overview & context index
- [docs/architecture.md](./docs/architecture.md) — System architecture, routing policy, and SQLite data model
- [docs/progress.md](./docs/progress.md) — Implementation milestones (M0–M5) & decision log
- [docs/troubleshooting.md](./docs/troubleshooting.md) — `ops-router doctor` & runtime troubleshooting guide
- [ide/roo-code-setup.md](./ide/roo-code-setup.md) — VS Code (Roo Code + Continue + MCP) setup kit
- [CHANGELOG.md](./CHANGELOG.md) — Release & change history
