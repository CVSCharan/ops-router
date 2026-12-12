# OpenCode & Codex CLI Setup

Run **OpenCode** or **OpenAI Codex CLI** through **ORP Gateway** (`127.0.0.1:4000/v1`) so every terminal coding session shares your monthly budget cap, Loop Guard, Secret Firewall, and SQLite Spend Ledger.

## 1. OpenCode (`opencode.json`)

Create `opencode.json` in your project root (or `~/.config/opencode/opencode.json`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "orp-gateway": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "ORP Gateway (Local FinOps)",
      "options": {
        "baseURL": "http://127.0.0.1:4000/v1",
        "apiKey": "{env:GATEWAY_API_KEY}"
      },
      "models": {
        "router/coding": { "name": "ORP Coding (Vetted + Cached)" },
        "router/plan": { "name": "ORP Plan (Architect)" },
        "router/fast": { "name": "ORP Fast (Utility)" },
        "router/free": { "name": "ORP Free ($0)" }
      }
    }
  }
}
```

## 2. OpenAI Codex CLI (`/v1/responses`)

ORP Gateway natively translates `/v1/responses` (streaming and tool calls) into OpenRouter completions:

```bash
export OPENAI_BASE_URL="http://127.0.0.1:4000/v1"
export OPENAI_API_KEY="<GATEWAY_API_KEY from .env>"
```
