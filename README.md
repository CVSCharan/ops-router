# OPS Router

Local, cross-platform OpenAI-compatible smart-routing gateway (`http://127.0.0.1:4000/v1`) for VS Code agents (Roo Code + Continue) backed by OpenRouter.

## Quickstart (< 5 Minutes)

Requires [`git`](https://git-scm.com/) and [`uv`](https://docs.astral.sh/uv/getting-started/installation/).

```bash
git clone <your-private-repo-url> && cd ops-router
uv sync --locked
uv run ops-router init
uv run ops-router serve
```

Verify your setup anytime with:

```bash
uv run ops-router doctor
```

## Documentation
- [docs/README.md](./docs/README.md) — Project overview & index
- [docs/architecture.md](./docs/architecture.md) — Architecture, routing profiles, and guardrails
- [docs/progress.md](./docs/progress.md) — Milestones & progress tracker
