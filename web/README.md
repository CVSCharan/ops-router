# ORP Gateway — Custom Web UI (`web/`)

Custom local cockpit for **ORP Gateway**, built with **Vite + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui** primitives (`cmdk`, `lucide-react`, `react-markdown`, `sonner`).

The production bundle compiles directly into [`../src/ui/dist/`](../src/ui/dist/) so `uv run orp-gateway serve` serves the UI on `http://127.0.0.1:4000/` with **zero Node.js required at runtime** ([`../src/ui/index.html`](../src/ui/index.html) remains as an offline fallback).

## Views (`src/components/views/`)

- `ChatView.tsx` — **Chat Playground** (human-readable categorized profiles/models, Active Model USD/INR price strip, bounded Multi-Chat history + Markdown/JSON export, `@File` / `@Git Diff` / `@GitHub` context attachments, SSE streaming)
- `FinOpsView.tsx` — **FinOps Spend** (monthly cap gauge, `$ USD`/`₹ INR` toggle, 14-day Daily Spend SVG chart, Request Spend Ledger with `generation_id` + CSV/JSON export + retention prune, OpenRouter `/api/v1/key` balance sync, Telegram alerts & digest)
- `CatalogBrainView.tsx` — **Model Brain** (categorized OpenRouter catalog: `code`, `chat`, `image`, `audio`, `video`, `free`, USD/INR per-1M pricing, Top-5 weighted Master Brain picks, **Use in Chat**, Urgent Refresh)
- `ProfilesView.tsx` — **Profiles & Smoke** (`config/profiles.yaml` inspection, UCB1 Bandit rankings, catalog sync, 4-case smoke-test gate)
- `GuardIdeView.tsx` — **Guard & IDE** (`orp-gateway doctor`, VS Code Roo Code / Continue connection snippets, loop events, metadata-only request logs)
- `WorkspacesView.tsx` — **Parallel Tasks** (ParaDev-style `.worktrees/<task>` management, `X-Orp-Task-Id` chat/IDE binding, per-task FinOps spend, diff preview, `pytest`-gated merge with in-app completion notifications)
- `OrpLogo.tsx` & `public/favicon.svg` — Custom **ORP Gateway** routing-prism SVG brand mark and favicon
- `lib/useParallelTasks.ts` — App-level concurrent SSE chat stream manager and In-App Notification Center state

## Development & Build

```bash
cd web
npm ci
npm run dev      # Local Vite dev server (proxy/API on 127.0.0.1:4000)
npm run lint     # Oxlint
npm run build    # Type-checks (tsc -b) and builds into ../src/ui/dist/
```
