import hashlib
import uuid

import fakeredis.aioredis
import pytest
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi.testclient import TestClient

from app.main import create_app
from app.vault.envelope import encrypt_upstream_key
from app.vault.ssrf import validate_custom_base_url
from brim_shared.errors import ProblemDetailError


def _gen_rsa_pair() -> tuple[bytes, rsa.RSAPrivateKey]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_pem = priv.public_key().public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    return pub_pem, priv


def test_envelope_encryption_and_aad_tenant_swap_fails() -> None:
    pub_pem, priv = _gen_rsa_pair()
    t1, t2, key_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    secret = "sk-proj-supersecret-1234567890ABCD"

    wrapped = encrypt_upstream_key(pub_pem, tenant_id=t1, key_id=key_id, version=1, plaintext=secret)
    assert secret not in repr(wrapped)
    assert wrapped.masked_preview == "sk-p...ABCD"

    dek = priv.decrypt(
        wrapped.wrapped_dek,
        padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    )
    plain = AESGCM(dek).decrypt(wrapped.nonce, wrapped.ciphertext, f"{t1}:{key_id}:1".encode())
    assert plain.decode() == secret

    with pytest.raises(InvalidTag):
        AESGCM(dek).decrypt(wrapped.nonce, wrapped.ciphertext, f"{t2}:{key_id}:1".encode())


@pytest.mark.asyncio
async def test_ssrf_blocks_cgnat_imds_userinfo_backslash_and_nxdomain() -> None:
    for bad in [
        "http://169.254.169.254/latest/meta-data",
        "https://100.100.100.200/latest",
        "https://10.0.0.1/v1",
        "https://127.0.0.1:8080/v1",
        "https://user:pass@8.8.8.8/v1",
        "https://169.254.169.254\\@8.8.8.8/v1",
        "http://8.8.8.8/v1",
        "https://nonexistent.invalid.brim.test/v1",
    ]:
        with pytest.raises(ProblemDetailError) as exc:
            await validate_custom_base_url(bad, allow_local=False)
        assert exc.value.code == "SSRF_FORBIDDEN"

    assert await validate_custom_base_url("https://8.8.8.8/v1", allow_local=False) == "https://8.8.8.8/v1"


def test_prod_mode_disables_dev_token() -> None:
    prod_app = create_app()  # defaults to production + dev_auth_enabled=False
    prod_client = TestClient(prod_app)
    assert prod_client.post("/dev/token", json={"email": "x@y.com", "role": "OWNER"}).status_code == 404


@pytest.mark.asyncio
async def test_control_plane_rbac_custody_idempotency_and_revocation() -> None:
    pub_pem, _ = _gen_rsa_pair()
    redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
    app = create_app(app_env="local", dev_auth_enabled=True, kek_pub_pem=pub_pem, redis_client=redis)
    client = TestClient(app)

    admin_tok = client.post("/dev/token", json={"email": "cto@acme.io", "role": "ADMIN"}).json()["access_token"]

    # Create ENVELOPE_VAULT tenant + duplicate slug -> 409
    t_idem = str(uuid.uuid4())
    t_resp = client.post(
        "/api/v1/tenants",
        json={"slug": "acme-ai", "name": "Acme AI", "custody_mode": "ENVELOPE_VAULT"},
        headers={"Authorization": f"Bearer {admin_tok}", "Idempotency-Key": t_idem},
    )
    assert t_resp.status_code == 201
    tenant_id = t_resp.json()["id"]
    assert client.post(
        "/api/v1/tenants",
        json={"slug": "acme-ai", "name": "Acme Copy", "custody_mode": "ENVELOPE_VAULT"},
        headers={"Authorization": f"Bearer {admin_tok}", "Idempotency-Key": str(uuid.uuid4())},
    ).status_code == 409

    # Create ZERO_CUSTODY tenant -> Vault key storage MUST be rejected (403)
    zc_tenant = client.post(
        "/api/v1/tenants",
        json={"slug": "zero-co", "name": "Zero Co", "custody_mode": "ZERO_CUSTODY"},
        headers={"Authorization": f"Bearer {admin_tok}", "Idempotency-Key": str(uuid.uuid4())},
    ).json()["id"]
    zc_tok = client.post("/dev/token", json={"email": "cto@acme.io", "role": "OWNER", "tenant_id": zc_tenant}).json()["access_token"]
    assert client.post(
        "/api/v1/vault/keys",
        json={"provider": "openai", "label": "nope", "api_key": "sk-proj-nope-123456"},
        headers={"Authorization": f"Bearer {zc_tok}", "Idempotency-Key": str(uuid.uuid4())},
    ).status_code == 403

    # Add AUDITOR member cleanly, have AUDITOR explicitly accept consent invite, and obtain tenant-scoped tokens
    admin_t_tok = client.post(
        "/dev/token", json={"email": "cto@acme.io", "role": "ADMIN", "tenant_id": tenant_id}
    ).json()["access_token"]
    assert client.post(
        "/api/v1/tenants/members",
        json={"email": "aud@acme.io", "role": "AUDITOR"},
        headers={"Authorization": f"Bearer {admin_t_tok}"},
    ).status_code == 201
    auditor_unscoped = client.post("/dev/token", json={"email": "aud@acme.io", "role": "AUDITOR"}).json()["access_token"]
    assert client.post(
        "/api/v1/tenants/invites/accept",
        json={"tenant_id": tenant_id},
        headers={"Authorization": f"Bearer {auditor_unscoped}"},
    ).status_code == 200
    auditor_t_tok = client.post(
        "/dev/token", json={"email": "aud@acme.io", "role": "AUDITOR", "tenant_id": tenant_id}
    ).json()["access_token"]

    # Non-member forged JWT role rejected -> 403
    stranger_tok = client.post(
        "/dev/token", json={"email": "stranger@evil.io", "role": "OWNER", "tenant_id": tenant_id}
    ).json()["access_token"]
    assert client.get("/api/v1/vault/keys", headers={"Authorization": f"Bearer {stranger_tok}"}).status_code == 403

    # AUDITOR forbidden from storing vault keys -> 403
    assert client.post(
        "/api/v1/vault/keys",
        json={"provider": "openai", "label": "prod", "api_key": "sk-proj-secret-9999"},
        headers={"Authorization": f"Bearer {auditor_t_tok}", "Idempotency-Key": str(uuid.uuid4())},
    ).status_code == 403

    # Store vault key + test Idempotency-Key conflict (409)
    vk_idem = str(uuid.uuid4())
    vk_resp = client.post(
        "/api/v1/vault/keys",
        json={"provider": "openai", "label": "prod", "api_key": "sk-proj-secret-9999"},
        headers={"Authorization": f"Bearer {admin_t_tok}", "Idempotency-Key": vk_idem},
    )
    assert vk_resp.status_code == 201
    vault_key_id = vk_resp.json()["id"]
    assert "sk-proj-secret-9999" not in vk_resp.text
    assert client.post(
        "/api/v1/vault/keys",
        json={"provider": "openai", "label": "prod-modified", "api_key": "sk-proj-secret-9999"},
        headers={"Authorization": f"Bearer {admin_t_tok}", "Idempotency-Key": vk_idem},
    ).status_code == 409

    # Cross-tenant DELETE returns 404
    assert client.delete(
        f"/api/v1/vault/keys/{vault_key_id}",
        headers={"Authorization": f"Bearer {zc_tok}"},
    ).status_code == 404

    # Create virtual key + test Idempotency-Key conflict (409) + permanent Redis revoke
    virt_idem = str(uuid.uuid4())
    virt_payload = {
        "name": "support-bot",
        "daily_cap_microcents": 500_000_000,
        "monthly_cap_microcents": 5_000_000_000,
        "routing_policy": {"mode": "balanced", "primary": {"vault_key_id": vault_key_id, "model": "gpt-4o-mini"}},
    }
    virt_resp = client.post(
        "/api/v1/virtual-keys",
        json=virt_payload,
        headers={"Authorization": f"Bearer {admin_t_tok}", "Idempotency-Key": virt_idem},
    )
    assert virt_resp.status_code == 201
    raw_vk = virt_resp.json()["virtual_key"]
    virt_id = virt_resp.json()["id"]
    assert raw_vk.startswith("brm_vk_")

    virt_payload_diff = {**virt_payload, "name": "other-bot"}
    assert client.post(
        "/api/v1/virtual-keys",
        json=virt_payload_diff,
        headers={"Authorization": f"Bearer {admin_t_tok}", "Idempotency-Key": virt_idem},
    ).status_code == 409

    rev = client.post(
        f"/api/v1/virtual-keys/{virt_id}/revoke",
        headers={"Authorization": f"Bearer {admin_t_tok}"},
    )
    assert rev.status_code == 200
    vk_sha = hashlib.sha256(raw_vk.encode()).hexdigest()
    assert await redis.get(f"brm:revoked:{vk_sha}") == "1"
    assert await redis.ttl(f"brm:revoked:{vk_sha}") == -1
