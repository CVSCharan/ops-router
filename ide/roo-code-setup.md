# VS Code Setup — Roo Code (or Cline) + Continue

## 1. Start the Local Gateway
```bash
uv run orp-gateway init     # first time only
uv run orp-gateway doctor   # verify environment
uv run orp-gateway serve    # runs at http://127.0.0.1:4000/v1
```
Grab your `GATEWAY_API_KEY` from `.env` (starts with `orpkey-...`).

---

## 2. Configure Roo Code (Recommended) or Cline
Open Roo Code settings → **API Provider**: `OpenAI Compatible`:
- **Base URL:** `http://127.0.0.1:4000/v1`
- **API Key:** `<your GATEWAY_API_KEY>`

Map each Roo Code mode to its matching gateway profile:
- **Architect (Plan) mode:** `router/plan`
- **Code (Act) mode:** `router/coding`
- **Ask / Utility mode:** `router/fast` (or `router/free` for \$0 Q&A)

### Optional: Copy Ignore & Rules into Your Target Repo
- Copy [`.rooignore`](./.rooignore) to `.rooignore` (and `.clineignore` if using Cline).
- Copy [`AGENTS.template.md`](./AGENTS.template.md) to `AGENTS.md` in your target project.

---

## 3. Configure Continue (Tab Autocomplete)
Copy [`continue-config.yaml`](./continue-config.yaml) to `~/.continue/config.yaml` and replace `<YOUR_GATEWAY_API_KEY>` with your `GATEWAY_API_KEY` from `.env`.

---

## 4. Configure Lean MCPs (3–5 Max)
See [`mcp-servers.json`](./mcp-servers.json) for the starter Context7 + Git MCP configuration. Keep unused MCPs disabled so tool schemas do not bloat every prompt turn.
