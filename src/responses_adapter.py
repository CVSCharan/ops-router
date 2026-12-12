"""OpenAI Responses API (/v1/responses) <-> Chat Completions translator for OpenCode & Codex CLI."""

from __future__ import annotations

import json
import uuid
from typing import Any, AsyncIterator


def _parts_to_openai_content(content: Any) -> str | list[dict[str, Any]]:
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return str(content or "")
    parts: list[dict[str, Any]] = []
    for item in content:
        if isinstance(item, str):
            parts.append({"type": "text", "text": item})
            continue
        if not isinstance(item, dict):
            continue
        itype = str(item.get("type") or "")
        if itype in {"input_text", "output_text", "text"}:
            parts.append({"type": "text", "text": str(item.get("text") or "")})
        elif itype == "input_image":
            url = item.get("image_url") or item.get("url")
            if isinstance(url, dict):
                url = url.get("url")
            if url:
                parts.append({"type": "image_url", "image_url": {"url": str(url)}})
    if len(parts) == 1 and parts[0].get("type") == "text":
        return str(parts[0]["text"])
    return parts or ""


def _normalize_tools(raw_tools: Any) -> list[dict[str, Any]] | None:
    if not isinstance(raw_tools, list) or not raw_tools:
        return None
    out: list[dict[str, Any]] = []
    for t in raw_tools:
        if not isinstance(t, dict):
            continue
        if "function" in t and isinstance(t["function"], dict):
            out.append(t)
        elif t.get("type") == "function" and t.get("name"):
            out.append(
                {
                    "type": "function",
                    "function": {
                        "name": str(t["name"]),
                        "description": str(t.get("description") or ""),
                        "parameters": t.get("parameters") or {"type": "object", "properties": {}},
                    },
                }
            )
    return out or None


def responses_to_openai_request(body: dict[str, Any]) -> dict[str, Any]:
    """Convert an OpenAI /v1/responses payload into /v1/chat/completions format."""
    messages: list[dict[str, Any]] = []
    instructions = body.get("instructions")
    if isinstance(instructions, str) and instructions.strip():
        messages.append({"role": "system", "content": instructions})

    raw_input = body.get("input")
    if isinstance(raw_input, str):
        messages.append({"role": "user", "content": raw_input})
    elif isinstance(raw_input, list):
        for item in raw_input:
            if isinstance(item, str):
                messages.append({"role": "user", "content": item})
                continue
            if not isinstance(item, dict):
                continue
            itype = str(item.get("type") or "message")
            if itype == "function_call":
                call_id = str(
                    item.get("call_id") or item.get("id") or f"call_{uuid.uuid4().hex[:8]}"
                )
                messages.append(
                    {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": call_id,
                                "type": "function",
                                "function": {
                                    "name": str(item.get("name") or ""),
                                    "arguments": str(item.get("arguments") or "{}"),
                                },
                            }
                        ],
                    }
                )
            elif itype == "function_call_output":
                out_val = item.get("output")
                out_text = (
                    out_val if isinstance(out_val, str) else json.dumps(out_val or "")
                )
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": str(item.get("call_id") or ""),
                        "content": out_text,
                    }
                )
            else:
                role = str(item.get("role") or "user")
                messages.append(
                    {"role": role, "content": _parts_to_openai_content(item.get("content"))}
                )

    out: dict[str, Any] = {
        "model": str(body.get("model") or "router/coding"),
        "messages": messages or [{"role": "user", "content": ""}],
        "stream": bool(body.get("stream", False)),
    }
    if body.get("max_output_tokens") is not None:
        out["max_tokens"] = int(body["max_output_tokens"])
    elif body.get("max_tokens") is not None:
        out["max_tokens"] = int(body["max_tokens"])
    if body.get("temperature") is not None:
        out["temperature"] = float(body["temperature"])
    tools = _normalize_tools(body.get("tools"))
    if tools:
        out["tools"] = tools
    if body.get("tool_choice") is not None:
        out["tool_choice"] = body["tool_choice"]
    return out


def openai_to_responses_response(data: dict[str, Any], *, requested_model: str) -> dict[str, Any]:
    """Convert a non-streaming /v1/chat/completions response into OpenAI Responses JSON."""
    choice = (data.get("choices") or [{}])[0]
    msg = choice.get("message") or {}
    text = str(msg.get("content") or "")
    usage = data.get("usage") or {}
    resp_id = f"resp_{uuid.uuid4().hex[:16]}"
    msg_id = f"msg_{uuid.uuid4().hex[:12]}"

    output: list[dict[str, Any]] = []
    if text or not msg.get("tool_calls"):
        output.append(
            {
                "id": msg_id,
                "type": "message",
                "status": "completed",
                "role": "assistant",
                "content": [{"type": "output_text", "text": text, "annotations": []}],
            }
        )
    for tc in msg.get("tool_calls") or []:
        fn = tc.get("function") or {}
        output.append(
            {
                "id": f"fc_{uuid.uuid4().hex[:12]}",
                "type": "function_call",
                "status": "completed",
                "call_id": str(tc.get("id") or f"call_{uuid.uuid4().hex[:8]}"),
                "name": str(fn.get("name") or ""),
                "arguments": str(fn.get("arguments") or "{}"),
            }
        )

    prompt_tokens = int(usage.get("prompt_tokens") or 0)
    completion_tokens = int(usage.get("completion_tokens") or 0)
    return {
        "id": resp_id,
        "object": "response",
        "status": "completed",
        "model": str(data.get("model") or requested_model),
        "output": output,
        "output_text": text,
        "usage": {
            "input_tokens": prompt_tokens,
            "output_tokens": completion_tokens,
            "total_tokens": prompt_tokens + completion_tokens,
        },
    }


def _sse_event(event: str, payload: dict[str, Any]) -> bytes:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")


async def stream_openai_to_responses_sse(
    openai_chunks: AsyncIterator[bytes], *, requested_model: str
) -> AsyncIterator[bytes]:
    """Translate OpenAI Chat Completions SSE chunks into OpenAI Responses SSE events."""
    resp_id = f"resp_{uuid.uuid4().hex[:16]}"
    msg_id = f"msg_{uuid.uuid4().hex[:12]}"
    yield _sse_event(
        "response.created",
        {
            "type": "response.created",
            "response": {"id": resp_id, "status": "in_progress", "model": requested_model},
        },
    )
    yield _sse_event(
        "response.output_item.added",
        {
            "type": "response.output_item.added",
            "output_index": 0,
            "item": {
                "id": msg_id,
                "type": "message",
                "status": "in_progress",
                "role": "assistant",
                "content": [],
            },
        },
    )

    full_text: list[str] = []
    usage_out = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
    buf = ""
    async for raw in openai_chunks:
        buf += raw.decode("utf-8", errors="ignore")
        while "\n" in buf:
            line, buf = buf.split("\n", 1)
            line = line.strip()
            if not line.startswith("data: "):
                continue
            data_str = line[6:].strip()
            if data_str == "[DONE]":
                break
            try:
                chunk = json.loads(data_str)
            except json.JSONDecodeError:
                continue
            if isinstance(chunk.get("usage"), dict):
                pt = int(chunk["usage"].get("prompt_tokens") or 0)
                ct = int(chunk["usage"].get("completion_tokens") or 0)
                usage_out = {"input_tokens": pt, "output_tokens": ct, "total_tokens": pt + ct}
            delta = ((chunk.get("choices") or [{}])[0].get("delta") or {}).get("content")
            if delta:
                full_text.append(delta)
                yield _sse_event(
                    "response.output_text.delta",
                    {
                        "type": "response.output_text.delta",
                        "item_id": msg_id,
                        "output_index": 0,
                        "content_index": 0,
                        "delta": delta,
                    },
                )

    joined = "".join(full_text)
    yield _sse_event(
        "response.output_text.done",
        {
            "type": "response.output_text.done",
            "item_id": msg_id,
            "output_index": 0,
            "content_index": 0,
            "text": joined,
        },
    )
    yield _sse_event(
        "response.completed",
        {
            "type": "response.completed",
            "response": {
                "id": resp_id,
                "object": "response",
                "status": "completed",
                "model": requested_model,
                "output_text": joined,
                "output": [
                    {
                        "id": msg_id,
                        "type": "message",
                        "status": "completed",
                        "role": "assistant",
                        "content": [{"type": "output_text", "text": joined, "annotations": []}],
                    }
                ],
                "usage": usage_out,
            },
        },
    )
    yield b"data: [DONE]\n\n"
