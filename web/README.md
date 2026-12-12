# ORP Gateway — Custom Web UI (`web/`)

Custom local cockpit for **ORP Gateway**, built with **Vite + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui** primitives (`cmdk`, `lucide-react`, `react-markdown`, `sonner`).

The production bundle compiles directly into [`../src/ui/dist/`](../src/ui/dist/) so `uv run orp-gateway serve` serves the UI on `http://127.0.0.1:4000/` with **zero Node.js required at runtime** ([`../src/ui/index.html`](../src/ui/index.html) remains as an offline fallback).

## Views (`src/components/views/` & `src/components/finops/`)

- `ChatView.tsx` — **Chat** (Direct & Hermes Runner, categorized profiles/models/custom providers, `$0` Prompt Optimizer, Multi-Chat history + Markdown/JSON export, `@File` / `@Git Diff` / `@GitHub` context, Workspaces & Worktrees dialogs, SSE streaming)
- `FinOpsView.tsx` + `finops/` — **Usage & Budget** (`FinOpsOverview.tsx`, `FinOpsLedger.tsx`, `FinOpsInsights.tsx`: monthly cap gauge, `$ USD`/`₹ INR` toggle, 14-day Daily Spend SVG chart, Request Log with `generation_id` + CSV/JSON export, Workspace/Repo spend breakdown, and Markdown Report export)
- `CatalogBrainView.tsx` + `ModelDetailPage.tsx` + `TopModelInspector.tsx` — **Models** (6 Category Benchmark Cards, Top-Split + Bottom-Grid inspector with **Dotted-Matrix Battery** & **4-Factor Radar**, deep-linkable `#brain/model/<slug>` page, All Models catalog, and `#brain/compare` 2–4 model matrix)
- `ProfilesView.tsx` — **Smart Routes** (`Route Rules` live `profiles.yaml` editor + **Auto-Pick Best**, and `Model Testing` 4-case verification & Live Outcome Win-Rate)
- `GuardIdeView.tsx` + `ConnectGuide.tsx` — **IDE Setup & Doctor & Logs** (Roo Code, Continue, Claude Code, OpenCode · Codex, Hermes Agent, cURL/SDK setup guides, Doctor checks, loop events, and request logs)
- `WorkspacesView.tsx` — **Workspaces & Isolated Worktrees** (First-class `data/workspaces.json` switcher + `.code-workspace` import/export + `.worktrees/<task>` management)
- `OrpLogo.tsx` & `public/favicon.svg` — Custom **ORP Gateway** routing-prism SVG brand mark and favicon
- `lib/useParallelTasks.ts` — App-level concurrent SSE chat stream manager (`X-Orp-Repo`, `X-Orp-Task-Id`) and In-App Notification Center state

## Development & Build

```bash
cd web
npm ci
npm run dev      # Local Vite dev server (proxy/API on 127.0.0.1:4000)
npm run lint     # Oxlint
npm test         # Vitest unit tests
npm run build    # Type-checks (tsc -b) and builds into ../src/ui/dist/
```
