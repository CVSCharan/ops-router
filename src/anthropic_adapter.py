"""Anthropic Messages API (/v1/messages) <-> OpenAI Chat Completions translator for Claude Code."""

from __future__ import annotations

import json
import uuid
from typing import Any, AsyncIterator


def _anthropic_content_to_text_or_parts(content: Any) -> str | list[dict[str, Any]]:
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return str(content or "")
    parts: list[dict[str, Any]] = []
    for block in content:
        if not isinstance(block, dict):
            continue
        btype = block.get("type")
        if btype == "text":
            parts.append({"type": "text", "text": str(block.get("text", ""))})
        elif btype == "image":
            src = block.get("source") if isinstance(block.get("source"), dict) else {}
            if src.get("type") == "base64":
                media = str(src.get("media_type") or "image/png")
                data = str(src.get("data") or "")
                parts.append(
                    {"type": "image_url", "image_url": {"url": f"data:{media};base64,{data}"}}
                )
    if len(parts) == 1 and parts[0].get("type") == "text":
        return str(parts[0]["text"])
    return parts or ""


def anthropic_to_openai_request(body: dict[str, Any]) -> dict[str, Any]:
    """Convert an Anthropic /v1/messages request into an OpenAI /v1/chat/completions payload."""
    messages: list[dict[str, Any]] = []
    system = body.get("system")
    if isinstance(system, str) and system.strip():
        messages.append({"role": "system", "content": system})
    elif isinstance(system, list):
        sys_text = "\n".join(
            str(b.get("text", ""))
            for b in system
            if isinstance(b, dict) and b.get("type") == "text"
        ).strip()
        if sys_text:
            messages.append({"role": "system", "content": sys_text})

    for msg in body.get("messages") or []:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role") or "user")
        content = msg.get("content")
        if role == "assistant" and isinstance(content, list):
            text_chunks: list[str] = []
            tool_calls: list[dict[str, Any]] = []
            for block in content:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text":
                    text_chunks.append(str(block.get("text", "")))
                elif block.get("type") == "tool_use":
                    tool_calls.append(
                        {
                            "id": str(block.get("id") or f"call_{uuid.uuid4().hex[:8]}"),
                            "type": "function",
                            "function": {
                                "name": str(block.get("name") or ""),
                                "arguments": json.dumps(block.get("input") or {}),
                            },
                        }
                    )
            out_msg: dict[str, Any] = {
                "role": "assistant",
                "content": "\n".join(text_chunks) if text_chunks else None,
            }
            if tool_calls:
                out_msg["tool_calls"] = tool_calls
            messages.append(out_msg)
        elif role == "user" and isinstance(content, list):
            tool_results = [
                b for b in content if isinstance(b, dict) and b.get("type") == "tool_result"
            ]
            other_blocks = [
                b for b in content if isinstance(b, dict) and b.get("type") != "tool_result"
            ]
            for tr in tool_results:
                tr_content = tr.get("content")
                if isinstance(tr_content, list):
                    tr_text = "\n".join(
                        str(x.get("text", ""))
                        for x in tr_content
                        if isinstance(x, dict) and x.get("type") == "text"
                    )
                else:
                    tr_text = str(tr_content or "")
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": str(tr.get("tool_use_id") or ""),
                        "content": tr_text,
                    }
                )
            if other_blocks:
                messages.append(
                    {"role": "user", "content": _anthropic_content_to_text_or_parts(other_blocks)}
                )
        else:
            messages.append({"role": role, "content": _anthropic_content_to_text_or_parts(content)})

    openai_req: dict[str, Any] = {
        "model": str(body.get("model") or "router/coding"),
        "messages": messages,
        "stream": bool(body.get("stream", False)),
    }
    if body.get("max_tokens") is not None:
        openai_req["max_tokens"] = int(body["max_tokens"])
    if body.get("temperature") is not None:
        openai_req["temperature"] = float(body["temperature"])
    if isinstance(body.get("stop_sequences"), list) and body["stop_sequences"]:
        openai_req["stop"] = body["stop_sequences"]

    tools = body.get("tools")
    if isinstance(tools, list) and tools:
        openai_req["tools"] = [
            {
                "type": "function",
                "function": {
                    "name": str(t.get("name") or ""),
                    "description": str(t.get("description") or ""),
                    "parameters": t.get("input_schema") or {"type": "object", "properties": {}},
                },
            }
            for t in tools
            if isinstance(t, dict) and t.get("name")
        ]
    return openai_req


def _map_finish_reason(reason: str | None) -> str:
    if reason == "tool_calls":
        return "tool_use"
    if reason == "length":
        return "max_tokens"
    return "end_turn"


def openai_to_anthropic_response(
    data: dict[str, Any],
    *,
    requested_model: str,
) -> dict[str, Any]:
    """Convert an OpenAI chat completion JSON response to Anthropic Messages format."""
    choices = data.get("choices") or []
    first = choices[0] if choices else {}
    msg = first.get("message") or {}
    blocks: list[dict[str, Any]] = []
    text = msg.get("content")
    if isinstance(text, str) and text:
        blocks.append({"type": "text", "text": text})
    for tc in msg.get("tool_calls") or []:
        fn = tc.get("function") or {}
        raw_args = fn.get("arguments") or "{}"
        try:
            parsed_input = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
        except ValueError:
            parsed_input = {"raw": str(raw_args)}
        blocks.append(
            {
                "type": "tool_use",
                "id": str(tc.get("id") or f"toolu_{uuid.uuid4().hex[:12]}"),
                "name": str(fn.get("name") or ""),
                "input": parsed_input
                if isinstance(parsed_input, dict)
                else {"value": parsed_input},
            }
        )
    if not blocks:
        blocks.append({"type": "text", "text": ""})

    usage = data.get("usage") or {}
    return {
        "id": str(data.get("id") or f"msg_{uuid.uuid4().hex[:16]}"),
        "type": "message",
        "role": "assistant",
        "model": requested_model,
        "content": blocks,
        "stop_reason": _map_finish_reason(first.get("finish_reason")),
        "stop_sequence": None,
        "usage": {
            "input_tokens": int(usage.get("prompt_tokens", 0) or 0),
            "output_tokens": int(usage.get("completion_tokens", 0) or 0),
        },
    }


async def stream_openai_to_anthropic_sse(
    openai_sse_lines: AsyncIterator[bytes],
    *,
    requested_model: str,
) -> AsyncIterator[bytes]:
    """Translate OpenAI SSE byte chunks into Anthropic Messages SSE events."""
    msg_id = f"msg_{uuid.uuid4().hex[:16]}"

    def _ev(event: str, payload: dict[str, Any]) -> bytes:
        return f"event: {event}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")

    yield _ev(
        "message_start",
        {
            "type": "message_start",
            "message": {
                "id": msg_id,
                "type": "message",
                "role": "assistant",
                "model": requested_model,
                "content": [],
                "stop_reason": None,
                "stop_sequence": None,
                "usage": {"input_tokens": 0, "output_tokens": 0},
            },
        },
    )

    block_idx = -1
    text_open = False
    tool_blocks: dict[int, int] = {}
    stop_reason = "end_turn"
    out_tokens = 0
    buf = ""

    async for raw_chunk in openai_sse_lines:
        buf += raw_chunk.decode("utf-8", errors="replace")
        while "\n" in buf:
            line, buf = buf.split("\n", 1)
            stripped = line.strip()
            if not stripped.startswith("data:"):
                continue
            payload_str = stripped[5:].strip()
            if payload_str == "[DONE]":
                continue
            try:
                chunk = json.loads(payload_str)
            except ValueError:
                continue

            usage = chunk.get("usage")
            if isinstance(usage, dict) and usage.get("completion_tokens") is not None:
                out_tokens = int(usage.get("completion_tokens") or 0)

            choices = chunk.get("choices") or []
            if not choices:
                continue
            c0 = choices[0]
            if c0.get("finish_reason"):
                stop_reason = _map_finish_reason(c0["finish_reason"])
            delta = c0.get("delta") or {}

            content_delta = delta.get("content")
            if isinstance(content_delta, str) and content_delta:
                if not text_open:
                    block_idx += 1
                    text_open = True
                    yield _ev(
                        "content_block_start",
                        {
                            "type": "content_block_start",
                            "index": block_idx,
                            "content_block": {"type": "text", "text": ""},
                        },
                    )
                yield _ev(
                    "content_block_delta",
                    {
                        "type": "content_block_delta",
                        "index": block_idx,
                        "delta": {"type": "text_delta", "text": content_delta},
                    },
                )

            for tc in delta.get("tool_calls") or []:
                tc_i = int(tc.get("index", 0))
                if tc_i not in tool_blocks:
                    if text_open:
                        yield _ev(
                            "content_block_stop", {"type": "content_block_stop", "index": block_idx}
                        )
                        text_open = False
                    block_idx += 1
                    tool_blocks[tc_i] = block_idx
                    fn = tc.get("function") or {}
                    yield _ev(
                        "content_block_start",
                        {
                            "type": "content_block_start",
                            "index": block_idx,
                            "content_block": {
                                "type": "tool_use",
                                "id": str(tc.get("id") or f"toolu_{uuid.uuid4().hex[:12]}"),
                                "name": str(fn.get("name") or ""),
                                "input": {},
                            },
                        },
                    )
                fn = tc.get("function") or {}
                args_part = fn.get("arguments")
                if isinstance(args_part, str) and args_part:
                    yield _ev(
                        "content_block_delta",
                        {
                            "type": "content_block_delta",
                            "index": tool_blocks[tc_i],
                            "delta": {"type": "input_json_delta", "partial_json": args_part},
                        },
                    )

    if text_open:
        yield _ev("content_block_stop", {"type": "content_block_stop", "index": block_idx})
    for idx in tool_blocks.values():
        yield _ev("content_block_stop", {"type": "content_block_stop", "index": idx})

    yield _ev(
        "message_delta",
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop_reason, "stop_sequence": None},
            "usage": {"output_tokens": out_tokens},
        },
    )
    yield _ev("message_stop", {"type": "message_stop"})
