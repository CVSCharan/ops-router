# Troubleshooting Guide (`orp-gateway doctor`)

Run `uv run orp-gateway doctor` (or `uv run orp-gateway doctor --network` to include OpenRouter reachability) whenever the gateway or IDE agent fails.

| Check / Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `[FAIL] python>=3.11` | Older system Python active | Run via `uv run orp-gateway ...` so `uv` uses the pinned Python 3.13 environment. |
| `[FAIL] env_file_present` or `openrouter_key_set` | `.env` not created or placeholder key left | Run `uv run orp-gateway init` and paste your OpenRouter key into `.env`. |
| `[FAIL] port_4000_free` | Another gateway instance or service is on `127.0.0.1:4000` | Stop the existing process or run `uv run orp-gateway serve --port 4001` (and update IDE Base URL). |
| `[FAIL] data_dir_writable` / `log_dir_writable` | Permission error on OS data/log folder | Check folder permissions or run `uv run orp-gateway init` again. |
| `[FAIL] openrouter_reachable` (`--network`) | Offline, proxy/firewall block, or DNS issue | Verify internet connectivity and `https://openrouter.ai/api/v1/models`. |
| `HTTP 401` in Roo Code / Continue | Wrong `GATEWAY_API_KEY` | Copy the exact `GATEWAY_API_KEY=orpkey-...` value from `.env` into your IDE settings. |
| `HTTP 429` (`Soft alert buffer reached`) | Monthly spend is between \$10 and \$15 | `router/reasoning` & `router/plan` are halted to protect your buffer; use `router/coding` or `router/free`, or adjust `SOFT_ALERT_USD` / `MONTHLY_CAP_USD`. |
| `HTTP 429` (`Loop detected`) | 3 identical tool calls/edits repeated | Review the failing step, fix the root cause, or start a fresh task thread. |
