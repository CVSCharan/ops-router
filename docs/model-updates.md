# OpenRouter Model Updates Report

- **Live catalog models:** 1
- **New releases detected:** 1
- **New free models:** 1
- **Price drops:** 0
- **Deprecated profile references:** 9

## Coding / Plan Candidates (`tools` + `>=128k` context)
- `qwen/qwen3-coder:free` *(run `orp-gateway smoke-test --model qwen/qwen3-coder:free` before promoting)*

## Price Drops
- None in this diff.

## Deprecated Profile References
- `router/autocomplete` references missing model `qwen/qwen-2.5-coder-32b-instruct`
- `router/autocomplete` references missing model `deepseek/deepseek-chat`
- `router/fast` references missing model `google/gemini-2.5-flash`
- `router/plan` references missing model `anthropic/claude-sonnet-4`
- `router/plan` references missing model `google/gemini-2.5-pro`
- `router/coding` references missing model `anthropic/claude-sonnet-4`
- `router/coding` references missing model `google/gemini-2.5-pro`
- `router/reasoning` references missing model `anthropic/claude-opus-4`
- `router/reasoning` references missing model `openai/o3`
