---
trigger: always_on
---

# Security Guardrails — 9X Ops Router

- Bind the gateway strictly to `127.0.0.1` (including any optional Docker port mapping).
- Require `GATEWAY_API_KEY` Bearer auth on all `/v1/*` routes.
- Never commit `.env`, API keys, `logs/`, `data/`, or `*.db`.
- Cloud agents and CI never receive `OPENROUTER_API_KEY` or real secrets.
