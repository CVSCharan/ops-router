# OPS — Personal "Cursor-Style" AI Coding Stack (OpenRouter + MCP)

> **Purpose:** Central context-retrieval hub for building a cost-effective, personal Cursor-equivalent coding setup using open-source IDE agents, MCP servers, and a local OpenRouter smart-routing gateway.

---

## 1. What We Are Building

Instead of paying \$20+/month for a locked-in AI IDE subscription—or reinventing an IDE from scratch—we are assembling an **industry-standard, cross-platform, personal Cursor-like stack** (`git clone` → `uv sync` → `uv run ops-router init` → `uv run ops-router serve`):

1. **IDE + Agent Layer (VS Code):** Open-source coding agents (**Roo Code / Cline** for multi-file agentic edits & terminal execution + **Continue** for fast inline tab-autocomplete).
2. **Tooling & Context Layer (MCP):** Model Context Protocol servers giving the agent deep repository, documentation, and web/tool context cleanly.
3. **Local Smart-Routing Gateway (`http://localhost:4000/v1`):** An OpenAI-compatible local proxy that routes each coding phase (`autocomplete`, `fast`, `plan`, `coding`, `reasoning`, `free`, `auto`) to the most cost-effective OpenRouter model, enforces `max_tokens` & budget caps, and tracks spend.
4. **Future-Proof Model Sync (`sync_models.py`):** Queries `GET https://openrouter.ai/api/v1/models` to discover new releases, price drops, `:free` models, and deprecations, keeping profiles current.

---

## 2. Documentation Map (Context Retrieval)

| Document | Purpose |
| :--- | :--- |
| [README.md](./README.md) | Project overview, revised Cursor-alternative stack, and doc index. |
| [architecture.md](./architecture.md) | Industry-standard architecture: IDE agents, MCP layer, Plan/Act model routing, prompt caching, and `sync_models.py`. |
| [progress.md](./progress.md) | Finalized implementation phases (Phase 0–4), checklists, and decision log. |

---

## 3. Current Status

- **Current Phase:** **Phase 0 — Architecture & Stack Finalization** (Revised for Personal Cursor-Style Setup)
- **Next Step:** Confirm Phase 0 preferences in [progress.md](./progress.md) and start **Phase 1**.
