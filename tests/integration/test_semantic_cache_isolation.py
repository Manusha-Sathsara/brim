import json
import os
import uuid

import httpx
import pytest
import redis.asyncio as aioredis
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import text

from app.vault.envelope import encrypt_upstream_key
from brim_mock_llm.main import create_mock_llm_app
from brim_proxy.cache.embedder import LocalEmbedder
from brim_proxy.cache.semantic_cache import SemanticCacheManager
from brim_proxy.main import PolicyRecord, ProxyStore, create_proxy_app
from brim_shared.db import make_async_engine, make_sessionmaker

ADMIN_URL = os.environ.get("BRIM_PG_ADMIN_URL", "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim")
APP_URL = os.environ.get("BRIM_PG_APP_URL", "postgresql+asyncpg://brim_app:brim_app_password@127.0.0.1:5433/brim")
REDIS_URL = os.environ.get("BRIM_REDIS_URL", "redis://127.0.0.1:6379/0")


async def _infra_available() -> bool:
    eng = make_async_engine(ADMIN_URL)
    r = aioredis.from_url(REDIS_URL, decode_responses=True)
    try:
        async with eng.connect() as conn:
            await conn.execute(text("SELECT 1"))
        await r.ping()
        return True
    except Exception:
        return False
    finally:
        await eng.dispose()
        await r.aclose()


@pytest.mark.asyncio
async def test_two_tier_semantic_cache_scoping_rls_and_synthetic_sse() -> None:
    if not await _infra_available():
        pytest.skip("Postgres/Valkey containers not reachable")

    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_pem = priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    priv_pem = priv.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())

    app_engine = make_async_engine(APP_URL)
    app_sm = make_sessionmaker(app_engine)
    r = aioredis.from_url(REDIS_URL, decode_responses=True)
    mock_app = create_mock_llm_app()

    t1, t2 = uuid.uuid4(), uuid.uuid4()
    v1, v2 = uuid.uuid4(), uuid.uuid4()
    vk1_id, vk2_id = uuid.uuid4(), uuid.uuid4()
    vk1_raw, vk2_raw = f"brm_vk_{uuid.uuid4().hex}", f"brm_vk_{uuid.uuid4().hex}"

    store = ProxyStore()
    store.seed_vault_key(v1, t1, "mock", "http://mock-llm/v1", encrypt_upstream_key(pub_pem, t1, v1, 1, "sk-t1"))
    store.seed_vault_key(v2, t2, "mock", "http://mock-llm/v1", encrypt_upstream_key(pub_pem, t2, v2, 1, "sk-t2"))
    store.seed_virtual_key(
        vk1_raw,
        PolicyRecord(
            tenant_id=t1,
            virtual_key_id=vk1_id,
            custody_mode="ENVELOPE_VAULT",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(v1), "model": "mock-gpt-4o"}},
        ),
    )
    store.seed_virtual_key(
        vk2_raw,
        PolicyRecord(
            tenant_id=t2,
            virtual_key_id=vk2_id,
            custody_mode="ENVELOPE_VAULT",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(v2), "model": "mock-gpt-4o"}},
        ),
    )

    embedder = LocalEmbedder()
    cache_mgr = SemanticCacheManager(redis_client=r, db_session_factory=app_sm, embedder=embedder)
    proxy_app = create_proxy_app(
        kek_priv_pem=priv_pem,
        store=store,
        upstream_client=httpx.AsyncClient(transport=httpx.ASGITransport(app=mock_app)),
        redis_client=r,
        cache_manager=cache_mgr,
    )

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=proxy_app), base_url="http://proxy") as client:
            # 1. Cold MISS for Tenant 1
            r1 = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "messages": [{"role": "system", "content": "Support bot"}, {"role": "user", "content": "How do I reset my password?"}]},
                headers={"Authorization": f"Bearer {vk1_raw}"},
            )
            assert r1.status_code == 200
            assert r1.headers["X-Brim-Cache-Status"] == "MISS"

            # 2. Tier-1 Exact HIT for Tenant 1 ($0 cost)
            r_exact = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "messages": [{"role": "system", "content": "Support bot"}, {"role": "user", "content": "How do I reset my password?"}]},
                headers={"Authorization": f"Bearer {vk1_raw}", "X-Brim-Session-Id": "s2"},
            )
            assert r_exact.status_code == 200
            assert r_exact.headers["X-Brim-Cache-Status"] == "HIT_EXACT"
            assert r_exact.headers["X-Brim-Cost-Microcents"] == "0"

            # 3. Tier-2 Semantic HIT on paraphrased prompt ($0 cost) + synthetic SSE replay
            r_sem = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "stream": True, "messages": [{"role": "system", "content": "Support bot"}, {"role": "user", "content": "How can I reset my password?"}]},
                headers={"Authorization": f"Bearer {vk1_raw}", "X-Brim-Session-Id": "s3"},
            )
            assert r_sem.status_code == 200
            assert r_sem.headers["X-Brim-Cache-Status"] == "HIT_SEMANTIC"
            sse_lines = [ln async for ln in r_sem.aiter_lines() if ln.startswith("data: ")]
            assert sse_lines[-1] == "data: [DONE]"

            # 3b. Unrelated prompt MUST MISS
            r_unrel = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "messages": [{"role": "system", "content": "Support bot"}, {"role": "user", "content": "What is your enterprise SLA refund policy?"}]},
                headers={"Authorization": f"Bearer {vk1_raw}", "X-Brim-Session-Id": "s3b"},
            )
            assert r_unrel.headers["X-Brim-Cache-Status"] == "MISS"

            # 4. Different system_prompt MUST MISS
            r_sys = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "messages": [{"role": "system", "content": "Billing bot"}, {"role": "user", "content": "How do I reset my password?"}]},
                headers={"Authorization": f"Bearer {vk1_raw}", "X-Brim-Session-Id": "s4"},
            )
            assert r_sys.headers["X-Brim-Cache-Status"] == "MISS"

            # 5. Cross-tenant isolation: Tenant 2 MUST MISS on identical prompt
            r_t2 = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "messages": [{"role": "system", "content": "Support bot"}, {"role": "user", "content": "How do I reset my password?"}]},
                headers={"Authorization": f"Bearer {vk2_raw}"},
            )
            assert r_t2.headers["X-Brim-Cache-Status"] == "MISS"

            # 6. Explicit null temperature/top_p + tools change MUST MISS and not crash
            r_tools = await client.post(
                "/v1/chat/completions",
                json={
                    "model": "mock-gpt-4o",
                    "temperature": None,
                    "top_p": None,
                    "tools": [{"type": "function", "function": {"name": "lookup"}}],
                    "messages": [{"role": "system", "content": "Support bot"}, {"role": "user", "content": "How do I reset my password?"}],
                },
                headers={"Authorization": f"Bearer {vk1_raw}", "X-Brim-Session-Id": "s6"},
            )
            assert r_tools.status_code == 200
            assert r_tools.headers["X-Brim-Cache-Status"] == "MISS"

            # 7. Revoked key in Redis MUST be rejected (401) even on warm cache entry
            vk1_sha = __import__("hashlib").sha256(vk1_raw.encode()).hexdigest()
            await r.set(f"brm:revoked:{vk1_sha}", "1")
            r_rev = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "messages": [{"role": "system", "content": "Support bot"}, {"role": "user", "content": "How do I reset my password?"}]},
                headers={"Authorization": f"Bearer {vk1_raw}"},
            )
            assert r_rev.status_code == 401
    finally:
        await app_engine.dispose()
        await r.aclose()
