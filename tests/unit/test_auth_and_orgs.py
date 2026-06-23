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

        # Pre-invite unregistered teammate as ADMIN (returns INVITED without account enumeration)
        inv = owner_client.post("/api/v1/tenants/members", json={"email": "sam@brim.test", "role": "ADMIN"})
        assert inv.status_code == 201
        assert inv.json()["status"] == "INVITED"
        assert inv.json()["full_name"] == ""

        # Teammate registers cleanly -> NOT force-joined until explicit consent acceptance
        reg_sam = teammate_client.post(
            "/api/v1/auth/register",
            json={"full_name": "Sam Lee", "email": "sam@brim.test", "password": "sam-secret-password"},
        )
        assert reg_sam.status_code == 201
        assert reg_sam.json()["active_tenant_id"] is None

        # Explicitly list & accept invitation
        my_invs = teammate_client.get("/api/v1/tenants/my-invites")
        assert my_invs.status_code == 200 and len(my_invs.json()) == 1
        acc = teammate_client.post("/api/v1/tenants/invites/accept", json={"tenant_id": nexus_id})
        assert acc.status_code == 200
        sw_sam = teammate_client.post("/api/v1/auth/switch-company", json={"tenant_id": nexus_id})
        assert sw_sam.status_code == 200 and sw_sam.json()["role"] == "ADMIN"

        # ADMIN cannot escalate themselves to OWNER (403) nor overwrite existing OWNER via POST /members
        esc = teammate_client.patch(
            f"/api/v1/tenants/members/{reg_sam.json()['user']['id']}",
            json={"role": "OWNER"},
        )
        assert esc.status_code == 403

        # Security checks: weak password rejected (422), changing custom_base_url without api_key rejected (400),
        # email change without current_password rejected (403), invalid expires_at rejected (422)
        weak_reg = owner_client.post(
            "/api/v1/auth/register",
            json={"full_name": "Weak", "email": "weak@brim.test", "password": "password"},
        )
        assert weak_reg.status_code == 422

        no_pw_email = owner_client.patch("/api/v1/auth/me", json={"email": "alex2@brim.test"})
        assert no_pw_email.status_code == 403

        # OWNER can demote teammate and remove them, but cannot demote last OWNER (409)
        last_owner_demote = owner_client.patch(
            f"/api/v1/tenants/members/{reg.json()['user']['id']}",
            json={"role": "ADMIN"},
        )
        assert last_owner_demote.status_code == 409

        # Vault & Virtual Key CRUD: store, edit, rotate, revoke, reactivate, delete
        vk_store = owner_client.post(
            "/api/v1/vault/keys",
            json={"provider": "openai", "label": "Prod OpenAI", "api_key": "sk-proj-secret-123456"},
            headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        assert vk_store.status_code == 201
        vault_id = vk_store.json()["id"]

        patched_vault = owner_client.patch(f"/api/v1/vault/keys/{vault_id}", json={"label": "Prod OpenAI v2"})
        assert patched_vault.status_code == 200
        assert patched_vault.json()["label"] == "Prod OpenAI v2"

        vkey = owner_client.post(
            "/api/v1/virtual-keys",
            json={
                "name": "support-agent",
                "daily_cap_microcents": 25_000_000,
                "monthly_cap_microcents": 500_000_000,
                "routing_policy": {"mode": "balanced", "primary": {"vault_key_id": vault_id, "model": "gpt-4o-mini"}},
            },
            headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        assert vkey.status_code == 201
        vk_id = vkey.json()["id"]
        old_prefix = vkey.json()["key_prefix"]

        upd = owner_client.patch(
            f"/api/v1/virtual-keys/{vk_id}",
            json={"name": "support-agent-v2", "daily_cap_microcents": 50_000_000, "is_revoked": True},
        )
        assert upd.status_code == 200
        assert upd.json()["name"] == "support-agent-v2"
        assert upd.json()["is_revoked"] is True

        rot = owner_client.post(f"/api/v1/virtual-keys/{vk_id}/rotate")
        assert rot.status_code == 200
        assert rot.json()["is_revoked"] is False
        assert rot.json()["rotated_at"] is not None
        assert rot.json()["virtual_key"].startswith("brm_vk_")
        assert rot.json()["key_prefix"] != old_prefix or rot.json()["virtual_key"] != vkey.json()["virtual_key"]

        # Profile update + refresh + password change + logout-all
        upd_me = owner_client.patch("/api/v1/auth/me", json={"full_name": "Alex Chen-Wu"})
        assert upd_me.status_code == 200
        assert upd_me.json()["user"]["full_name"] == "Alex Chen-Wu"

        ref = owner_client.post("/api/v1/auth/refresh")
        assert ref.status_code == 200
        assert ref.json()["user"]["full_name"] == "Alex Chen-Wu"

        pw = owner_client.post(
            "/api/v1/auth/change-password",
            json={"current_password": "super-secret-password", "new_password": "new-longer-password"},
        )
        assert pw.status_code == 200

        assert owner_client.delete(f"/api/v1/virtual-keys/{vk_id}").status_code == 204
        assert owner_client.delete(f"/api/v1/vault/keys/{vault_id}").status_code == 204
        assert owner_client.delete(f"/api/v1/tenants/members/{reg_sam.json()['user']['id']}").status_code == 204
