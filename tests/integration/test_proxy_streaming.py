import json
import uuid

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app.vault.envelope import encrypt_upstream_key
from brim_mock_llm.main import create_mock_llm_app
from brim_proxy.main import PolicyRecord, ProxyStore, create_proxy_app


def _gen_rsa_pem_pair() -> tuple[bytes, bytes]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv_pem = priv.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    pub_pem = priv.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return pub_pem, priv_pem


@pytest.mark.asyncio
async def test_proxy_envelope_vault_chat_embeddings_and_zero_custody() -> None:
    pub_pem, priv_pem = _gen_rsa_pem_pair()
    mock_app = create_mock_llm_app()
    mock_transport = httpx.ASGITransport(app=mock_app)

    t_id, vault_id, vk_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    upstream_secret = "sk-real-upstream-secret-9999"
    wrapped = encrypt_upstream_key(pub_pem, tenant_id=t_id, key_id=vault_id, version=1, plaintext=upstream_secret)

    raw_vk = "brm_vk_test_key_123"
    store = ProxyStore()
    store.seed_vault_key(
        vault_id=vault_id,
        tenant_id=t_id,
        provider="mock",
        custom_base_url="http://mock-llm/v1",
        wrapped=wrapped,
    )
    store.seed_virtual_key(
        raw_key=raw_vk,
        policy=PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=vk_id,
            custody_mode="ENVELOPE_VAULT",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(vault_id), "model": "mock-gpt-4o"}},
        ),
    )
    zc_policy_id = uuid.uuid4()
    store.seed_zero_custody_policy(
        policy_key="brm_zc_pol_1",
        policy=PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=zc_policy_id,
            custody_mode="ZERO_CUSTODY",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            routing_policy={"mode": "balanced", "primary": {"provider": "mock", "model": "mock-gpt-4o", "base_url": "http://mock-llm/v1"}},
        ),
    )

    proxy_app = create_proxy_app(
        kek_priv_pem=priv_pem,
        store=store,
        upstream_client=httpx.AsyncClient(transport=mock_transport),
    )
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=proxy_app), base_url="http://proxy") as client:
        # 1. Envelope Vault non-streaming chat completion
        r1 = await client.post(
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "Hello Brim"}]},
            headers={"Authorization": f"Bearer {raw_vk}"},
        )
        assert r1.status_code == 200
        assert r1.headers["X-Brim-Cache-Status"] == "MISS"
        assert int(r1.headers["X-Brim-Cost-Microcents"]) > 0
        assert r1.json()["choices"][0]["message"]["content"] == "Mock reply: Hello Brim"

        # 2. Embeddings proxy
        r_emb = await client.post(
            "/v1/embeddings",
            json={"model": "text-embedding-3-small", "input": "hello"},
            headers={"Authorization": f"Bearer {raw_vk}"},
        )
        assert r_emb.status_code == 200
        assert len(r_emb.json()["data"][0]["embedding"]) == 8

        # 3. ZERO_CUSTODY composite 2-line token (brm_zc_<policy>:<upstream_sk>) -> zero key stored
        r_zc = await client.post(
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "Zero custody test"}]},
            headers={"Authorization": "Bearer brm_zc_pol_1:sk-ephemeral-zc-key"},
        )
        assert r_zc.status_code == 200
        assert mock_app.state.last_seen_auth == "Bearer sk-ephemeral-zc-key"
        assert "sk-ephemeral-zc-key" not in json.dumps(store.usage_buffer)


@pytest.mark.asyncio
async def test_proxy_sse_streaming_and_midstream_disconnect_reconciles() -> None:
    pub_pem, priv_pem = _gen_rsa_pem_pair()
    mock_app = create_mock_llm_app()
    proxy_app = create_proxy_app(
        kek_priv_pem=priv_pem,
        store=ProxyStore.with_demo_key(pub_pem),
        upstream_client=httpx.AsyncClient(transport=httpx.ASGITransport(app=mock_app)),
    )
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=proxy_app), base_url="http://proxy") as client:
        async with client.stream(
            "POST",
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "stream": True, "messages": [{"role": "user", "content": "Stream me"}]},
            headers={"Authorization": "Bearer brm_vk_demo"},
        ) as resp:
            assert resp.status_code == 200
            lines = [line async for line in resp.aiter_lines() if line.startswith("data: ")]
        assert lines[-1] == "data: [DONE]"
        assert mock_app.state.last_payload.get("stream_options", {}).get("include_usage") is True

        # Mid-stream abort: read 1 chunk then close -> fallback tiktoken usage still recorded
        async with client.stream(
            "POST",
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "stream": True, "messages": [{"role": "user", "content": "Abort early"}]},
            headers={"Authorization": "Bearer brm_vk_demo"},
        ) as resp2:
            async for line in resp2.aiter_lines():
                if line.startswith("data: "):
                    break
        assert len(proxy_app.state.store.usage_buffer) >= 2


@pytest.mark.asyncio
async def test_proxy_handles_upstream_502_non_json_pii_sse_rehydration_and_revoked_zc() -> None:
    pub_pem, priv_pem = _gen_rsa_pem_pair()
    mock_app = create_mock_llm_app()
    t_id, v_id, vk_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    wrapped = encrypt_upstream_key(pub_pem, tenant_id=t_id, key_id=v_id, version=1, plaintext="sk-123456")

    store = ProxyStore()
    store.seed_vault_key(v_id, t_id, "mock", "http://mock-llm/v1", wrapped)
    store.seed_virtual_key(
        "brm_vk_ok",
        PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=vk_id,
            custody_mode="ENVELOPE_VAULT",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(v_id), "model": "mock-gpt-4o"}},
        ),
    )
    store.seed_zero_custody_policy(
        "brm_zc_revoked",
        PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=uuid.uuid4(),
            custody_mode="ZERO_CUSTODY",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            is_revoked=True,
            routing_policy={"mode": "balanced", "primary": {"provider": "mock", "model": "mock-gpt-4o", "base_url": "http://mock-llm/v1"}},
        ),
    )
    store.seed_zero_custody_policy(
        "brm_zc_active",
        PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=uuid.uuid4(),
            custody_mode="ZERO_CUSTODY",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            routing_policy={"mode": "balanced", "primary": {"provider": "mock", "model": "mock-gpt-4o", "base_url": "http://mock-llm/v1"}},
        ),
    )

    proxy_app = create_proxy_app(
        kek_priv_pem=priv_pem,
        store=store,
        upstream_client=httpx.AsyncClient(transport=httpx.ASGITransport(app=mock_app)),
    )
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=proxy_app), base_url="http://proxy") as client:
        # Negative max_tokens rejected 422
        bad = await client.post(
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "max_tokens": -100, "messages": [{"role": "user", "content": "hi"}]},
            headers={"Authorization": "Bearer brm_vk_ok"},
        )
        assert bad.status_code == 422

        # Revoked ZC policy via X-Upstream-Authorization rejected 401
        rev_zc = await client.post(
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "hi"}]},
            headers={"X-Brim-Policy-Key": "brm_zc_revoked", "X-Upstream-Authorization": "Bearer sk-ephemeral"},
        )
        assert rev_zc.status_code == 401

        # Active ZC policy via X-Brim-Policy-Key + X-Upstream-Authorization works
        ok_zc = await client.post(
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "hello"}]},
            headers={"X-Brim-Policy-Key": "brm_zc_active", "X-Upstream-Authorization": "Bearer sk-ephemeral"},
        )
        assert ok_zc.status_code == 200

        # Streaming PII scrubbing + rehydration round-trip
        async with client.stream(
            "POST",
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "stream": True, "messages": [{"role": "user", "content": "Reach alice@acme.io"}]},
            headers={"Authorization": "Bearer brm_vk_ok"},
        ) as sresp:
            chunks = [line async for line in sresp.aiter_lines() if line.startswith("data: ") and line != "data: [DONE]"]
        joined = "".join(json.loads(c[6:])["choices"][0]["delta"].get("content", "") for c in chunks)
        assert "alice@acme.io" in joined
        assert "alice@acme.io" not in json.dumps(mock_app.state.last_payload)

        # Non-JSON upstream 502 returns 502 cleanly (no unhandled JSONDecodeError)
        mock_app.state.fault_status = 502
        mock_app.state.fault_non_json = True
        r502 = await client.post(
            "/v1/chat/completions",
            json={"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "fail"}]},
            headers={"Authorization": "Bearer brm_vk_ok"},
        )
        assert r502.status_code == 502
