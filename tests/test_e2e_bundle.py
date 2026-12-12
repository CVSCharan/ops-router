"""Full-stack bundle smoke tests verifying compiled React UI + FastAPI gateway integration."""

from __future__ import annotations

import re
from pathlib import Path

from fastapi.testclient import TestClient

from src import db, gateway


def test_compiled_ui_bundle_and_assets_served(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "gateway.db"
    db.init_db(db_path)
    monkeypatch.setattr(gateway.settings, "db_path", db_path)
    monkeypatch.setattr(gateway.settings, "gateway_api_key", "e2e-test-key")

    client = TestClient(gateway.app)

    root_resp = client.get("/")
    assert root_resp.status_code == 200
    assert '<div id="root"></div>' in root_resp.text

    # Verify compiled JS/CSS assets referenced by index.html are served with immutable caching
    asset_matches = re.findall(r'(?:src|href)="(/assets/[^"]+)"', root_resp.text)
    assert len(asset_matches) >= 1
    for asset_path in asset_matches[:3]:
        asset_resp = client.get(asset_path)
        assert asset_resp.status_code == 200
        assert "immutable" in asset_resp.headers.get("cache-control", "")

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # Protected API rejects missing auth and accepts valid Bearer token with no-store header
    assert client.get("/api/spend").status_code == 401
    spend = client.get("/api/spend", headers={"Authorization": "Bearer e2e-test-key"})
    assert spend.status_code == 200
    assert "no-store" in spend.headers.get("cache-control", "")

    # /api/master-brain/endpoints route is registered and returns 200 (never 404)
    ep = client.get(
        "/api/master-brain/endpoints?model=invalid",
        headers={"Authorization": "Bearer e2e-test-key"},
    )
    assert ep.status_code == 200
    assert ep.json() == {"model": "invalid", "endpoints": []}
