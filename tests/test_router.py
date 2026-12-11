"""Unit tests for the zero-cost router/auto heuristic and hash-based loop guard."""

from __future__ import annotations

from src.loop_guard import LoopGuard
from src.router import classify_auto_role


def test_auto_router_routes_fim_to_autocomplete() -> None:
    role = classify_auto_role({"prompt": "def add(a, b):", "suffix": "return a + b"})
    assert role == "router/autocomplete"


def test_auto_router_routes_tools_to_coding() -> None:
    role = classify_auto_role(
        {
            "tools": [{"type": "function", "function": {"name": "edit_file"}}],
            "messages": [{"role": "user", "content": "fix bug"}],
        }
    )
    assert role == "router/coding"


def test_auto_router_routes_long_or_plan_mode_to_plan() -> None:
    assert (
        classify_auto_role(
            {"messages": [{"role": "user", "content": "design auth"}]},
            mode="architect",
        )
        == "router/plan"
    )
    assert (
        classify_auto_role({"messages": [{"role": "user", "content": "x" * 900}]}) == "router/plan"
    )


def test_auto_router_routes_short_utility_to_fast() -> None:
    role = classify_auto_role({"messages": [{"role": "user", "content": "summarize this"}]})
    assert role == "router/fast"


def test_auto_router_cascades_short_multiturn_followup_to_fast() -> None:
    """Short non-code follow-up after a coding turn cascades to router/fast."""
    role = classify_auto_role(
        {
            "messages": [
                {"role": "user", "content": "Fix this:\n```python\nx=1\n```"},
                {"role": "assistant", "content": "Fixed it."},
                {"role": "user", "content": "write a commit message"},
            ]
        }
    )
    assert role == "router/fast"


def test_loop_guard_escalates_on_third_repeat_then_halts() -> None:
    guard = LoopGuard(threshold=3)
    repeated_messages = [
        {
            "role": "assistant",
            "tool_calls": [{"function": {"name": "edit_file", "arguments": '{"path":"app.py"}'}}],
        },
        {"role": "user", "content": "error: syntax error"},
    ]

    _, a1 = guard.check("s1", repeated_messages)
    _, a2 = guard.check("s1", repeated_messages)
    h3, a3 = guard.check("s1", repeated_messages)
    h4, a4 = guard.check("s1", repeated_messages)

    assert a1 == "ok"
    assert a2 == "ok"
    assert a3 == "escalate"
    assert h3 is not None
    assert a4 == "halt"
    assert h4 == h3
