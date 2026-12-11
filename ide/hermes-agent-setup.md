# Hermes Agent Harness Integration (`NousResearch/hermes-agent`)

[Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT) is an open-source autonomous agent harness with 60+ tools, MCP support, and file-based memory/skills (`MEMORY.md`, `USER.md`). Because it supports any OpenAI-compatible endpoint, it plugs directly into **ORP Gateway** (`http://127.0.0.1:4000/v1`) so all autonomous runs share your **\$15/month cap**, **loop guard**, and **SQLite FinOps telemetry**.

---

## 1. Start ORP Gateway
```bash
uv run orp-gateway serve
```

## 2. Point Hermes Agent at ORP Gateway
Configure Hermes Agent's custom OpenAI-compatible provider with:
- **Base URL:** `http://127.0.0.1:4000/v1`
- **API Key:** `<your GATEWAY_API_KEY from .env>`
- **Model:**
  - `router/coding` — Multi-file engineering & tool execution
  - `router/plan` — Architectural planning
  - `router/auto` — Heuristic routing across roles

## 3. Recommended Safety Rules
- Use Hermes Agent's Docker/sandbox isolation when running untrusted shell commands.
- Keep your OpenRouter key **only** in `orp-gateway/.env` (Hermes only sees `GATEWAY_API_KEY`).
- Review `uv run orp-gateway spend` and `uv run orp-gateway rank` weekly to see how Hermes sessions perform per model.
