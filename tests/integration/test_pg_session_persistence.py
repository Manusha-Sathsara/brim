import os
import uuid

from fastapi.testclient import TestClient
import pytest

from app.main import create_app

APP_DB_URL = os.environ.get(
    "BRIM_PG_APP_URL",
    "postgresql+asyncpg://brim_app:brim_app_password@127.0.0.1:5433/brim",
)


def test_session_survives_control_plane_restart_via_postgres(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BRIM_DATABASE_URL", APP_DB_URL)
    email = f"persist-{uuid.uuid4().hex[:8]}@brim.test"

    app1 = create_app(app_env="local", dev_auth_enabled=True)
    with TestClient(app1) as c1:
        reg = c1.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Persist Tester",
                "email": email,
                "password": "persist-password-123",
                "company_name": f"Persist Co {uuid.uuid4().hex[:4]}",
            },
        )
        assert reg.status_code == 201, reg.text
        cookie_val = c1.cookies.get("brim_session")
        assert cookie_val
        tid = reg.json()["active_tenant_id"]

    # Simulate fresh process restart / new replica loading persisted JWKS & hydrated store from Postgres
    app2 = create_app(app_env="local", dev_auth_enabled=True)
    with TestClient(app2) as c2:
        c2.cookies.set("brim_session", cookie_val)
        me = c2.get("/api/v1/auth/me")
        assert me.status_code == 200, me.text
        assert me.json()["user"]["email"] == email
        assert me.json()["active_tenant_id"] == tid
        orgs = c2.get("/api/v1/tenants")
        assert orgs.status_code == 200
        assert any(o["id"] == tid for o in orgs.json())
