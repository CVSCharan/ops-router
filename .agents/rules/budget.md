---
trigger: always_on
---

# Budget & Data Guardrails — 9X Ops Router

- Enforce the \$15/month cap in the gateway before every upstream call (\$10 soft alert, final \$5 buffer halts `reasoning`/`plan` escalations).
- Never route or fall back from `coding` or `plan` to weak/tiny models.
- Stream `/v1/chat/completions` SSE chunks transparently without buffering (`stream_options: {"include_usage": true}`) and preserve `tool_calls` deltas.
- Use embedded SQLite (`data/gateway.db`, WAL mode) only—no Postgres, Redis, vector DB, or semantic cache.
- Log metadata only (`role`, `model`, `provider`, `prompt_tokens`, `completion_tokens`, `cached_tokens`, `cost`, `latency`, `status`, `fallback_used`); debug body capture is opt-in with automatic expiry.
