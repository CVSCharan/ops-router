"""Hermetic tests for production hardening (rate limiting, payload limit, security headers)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from src import gateway


def test_api_security_headers_no_store_and_nosniff() -> None:
    """/api/* responses must include Cache-Control: no-store and nosniff."""
    client = TestClient(gateway.app)
    res = client.get("/api/local-session")
    assert res.status_code == 200
    assert res.headers.get("cache-control") == "no-store"
    assert res.headers.get("x-content-type-options") == "nosniff"


def test_payload_size_limit_returns_413(monkeypatch) -> None:
    """Requests declaring Content-Length > max_request_bytes are rejected with HTTP 413."""
    monkeypatch.setattr(gateway.settings, "max_request_bytes", 128)
    client = TestClient(gateway.app)
    headers = {
        "Authorization": f"Bearer {gateway.settings.gateway_api_key}",
        "Content-Type": "application/json",
    }
    res = client.post(
        "/v1/chat/completions", headers=headers, json={"model": "x", "pad": "a" * 300}
    )
    assert res.status_code == 413


def test_sliding_window_rate_limit_returns_429(monkeypatch) -> None:
    """Exceeding rate_limit_rpm on /v1/chat/completions returns HTTP 429 with Retry-After."""
    gateway._rate_buckets.clear()
    monkeypatch.setattr(gateway.settings, "rate_limit_rpm", 2)
    client = TestClient(gateway.app)
    headers = {"Authorization": f"Bearer {gateway.settings.gateway_api_key}"}

    # First 2 hit validation (400 missing model) and consume quota; 3rd is rate-limited (429)
    r1 = client.post("/v1/chat/completions", headers=headers, json={})
    r2 = client.post("/v1/chat/completions", headers=headers, json={})
    r3 = client.post("/v1/chat/completions", headers=headers, json={})
    assert r1.status_code == 400
    assert r2.status_code == 400
    assert r3.status_code == 429
    assert r3.headers.get("retry-after") == "60"
    gateway._rate_buckets.clear()
