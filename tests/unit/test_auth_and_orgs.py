import uuid
from fastapi.testclient import TestClient

from app.main import create_app


def test_register_login_cookie_session_and_company_switching() -> None:
    app = create_app(app_env="local", dev_auth_enabled=True)
    with TestClient(app) as client:
        # 1. Register user + initial company cleanly in one flow
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Maya Patel",
                "email": "Maya@AcmeRobotics.com",
                "password": "correct-horse-battery",
                "company_name": "Acme Robotics",
            },
        )
        assert reg.status_code == 201, reg.text
        data = reg.json()
        assert data["user"]["email"] == "maya@acmerobotics.com"
        assert data["user"]["full_name"] == "Maya Patel"
        assert "password_hash" not in data["user"]
        assert len(data["companies"]) == 1
        acme_id = data["companies"][0]["id"]
        assert data["companies"][0]["slug"] == "acme-robotics"
        assert data["companies"][0]["role"] == "OWNER"
        assert "brim_session" in client.cookies

        # Duplicate registration fails 409
        dup = client.post(
            "/api/v1/auth/register",
            json={"full_name": "Dup", "email": "maya@acmerobotics.com", "password": "correct-horse-battery"},
        )
        assert dup.status_code == 409

        # 2. Cookie session works directly on /api/v1/auth/me without Bearer header
        me = client.get("/api/v1/auth/me")
        assert me.status_code == 200
        assert me.json()["user"]["email"] == "maya@acmerobotics.com"
        assert me.json()["active_tenant_id"] == acme_id

        # 3. Create second company without manual slug -> auto-slug generated
        second = client.post(
            "/api/v1/tenants",
            json={"name": "Northstar AI Labs", "custody_mode": "ZERO_CUSTODY"},
            headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        assert second.status_code == 201, second.text
        north_id = second.json()["id"]
        assert second.json()["slug"] == "northstar-ai-labs"

        # List companies returns both Acme & Northstar
        orgs = client.get("/api/v1/tenants")
        assert orgs.status_code == 200
        assert {o["id"] for o in orgs.json()} == {acme_id, north_id}

        # Switch active company issues scoped token and updates session cookie
        sw = client.post("/api/v1/auth/switch-company", json={"tenant_id": north_id})
        assert sw.status_code == 200
        assert sw.json()["active_tenant_id"] == north_id
        me2 = client.get("/api/v1/auth/me")
        assert me2.json()["active_tenant_id"] == north_id

        # Invite teammate and list company members
        inv = client.post("/api/v1/tenants/members", json={"email": "finops@acmerobotics.com", "role": "FINOPS"})
        assert inv.status_code == 201
        members = client.get("/api/v1/tenants/members")
        assert members.status_code == 200
        assert any(m["role"] == "FINOPS" for m in members.json())

        # Logout clears cookie and revokes active JWT jti; logout-all revokes all older tokens too
        captured_token = data["access_token"]
        sw_token = sw.json()["access_token"]
        client.post("/api/v1/auth/logout")
        assert client.get("/api/v1/auth/me").status_code == 401
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {sw_token}"}).status_code == 401
        client.post("/api/v1/auth/logout-all", headers={"Authorization": f"Bearer {captured_token}"})
        assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {captured_token}"}).status_code == 401

        bad_login = client.post("/api/v1/auth/login", json={"email": "maya@acmerobotics.com", "password": "wrong-password"})
        assert bad_login.status_code == 401

        good_login = client.post(
            "/api/v1/auth/login",
            json={"email": "maya@acmerobotics.com", "password": "correct-horse-battery"},
        )
        assert good_login.status_code == 200
        assert len(good_login.json()["companies"]) == 2


def test_crud_invite_reconciliation_rbac_and_profile_updates() -> None:
    app = create_app(app_env="local", dev_auth_enabled=True, kek_pub_pem=None)
    from app.auth.jwt_rbac import generate_dev_jwks
    _, kek_pub = generate_dev_jwks()
    app.state.kek_pub_pem = kek_pub

    with TestClient(app) as owner_client, TestClient(app) as teammate_client:
        # Owner registers and creates workspace
        reg = owner_client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Alex Chen",
                "email": "alex@brim.test",
                "password": "super-secret-password",
                "company_name": "Nexus Compute",
            },
        )
        assert reg.status_code == 201
        nexus_id = reg.json()["active_tenant_id"]

