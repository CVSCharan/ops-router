# Hermes Agent Harness Integration (`NousResearch/hermes-agent`)

[Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT) is an open-source autonomous agent harness with 60+ tools, MCP support, and file-based memory/skills (`MEMORY.md`, `USER.md`). Because it supports any OpenAI-compatible endpoint, it plugs directly into **OPS Router** (`http://127.0.0.1:4000/v1`) so all autonomous runs share your **\$15/month cap**, **loop guard**, and **SQLite FinOps telemetry**.

---

## 1. Start OPS Router
```bash
uv run ops-router serve
```

## 2. Point Hermes Agent at OPS Router
Configure Hermes Agent's custom OpenAI-compatible provider with:
- **Base URL:** `http://127.0.0.1:4000/v1`
- **API Key:** `<your GATEWAY_API_KEY from .env>`
- **Model:**
  - `router/coding` — Multi-file engineering & tool execution
  - `router/plan` — Architectural planning
  - `router/auto` — Heuristic routing across roles

## 3. Recommended Safety Rules
- Use Hermes Agent's Docker/sandbox isolation when running untrusted shell commands.
- Keep your OpenRouter key **only** in `ops-router/.env` (Hermes only sees `GATEWAY_API_KEY`).
- Review `uv run ops-router spend` and `uv run ops-router rank` weekly to see how Hermes sessions perform per model.
