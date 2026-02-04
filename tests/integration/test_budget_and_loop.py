import asyncio
import os
import uuid

import httpx
import pytest
import redis.asyncio as aioredis
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from brim_mock_llm.main import create_mock_llm_app
from brim_proxy.guardrails.budget_lua import BudgetManager
from brim_proxy.guardrails.loop_detector import LoopDetector
from brim_proxy.guardrails.pii_scrubber import rehydrate_pii, scrub_pii_deterministic
from brim_proxy.main import PolicyRecord, ProxyStore, create_proxy_app
from app.vault.envelope import encrypt_upstream_key

REDIS_URL = os.environ.get("BRIM_REDIS_URL", "redis://127.0.0.1:6379/0")


async def _redis_available() -> bool:
    r = aioredis.from_url(REDIS_URL, decode_responses=True)
    try:
        await r.ping()
        return True
    except Exception:
        return False
    finally:
        await r.aclose()


def test_deterministic_pii_scrubber_preserves_cache_and_rehydrates() -> None:
    salt = b"tenant-daily-salt"
    s1, rmap1 = scrub_pii_deterministic("Email alice@acme.io and key sk-proj-abc1234567890", salt)
    s2, _ = scrub_pii_deterministic("Email alice@acme.io and key sk-proj-abc1234567890", salt)
    assert s1 == s2  # Same input + same day salt => identical prompt => cache preserved!
    assert "alice@acme.io" not in s1
    assert "sk-proj-abc1234567890" not in s1

    restored = rehydrate_pii(f"Sent reply to {s1.split()[1]}", rmap1)
    assert "alice@acme.io" in restored


@pytest.mark.asyncio
async def test_redis_lua_concurrent_budget_hydration_loop_and_revocation() -> None:
    if not await _redis_available():
        pytest.skip("Valkey not reachable on 127.0.0.1:6379")

    r = aioredis.from_url(REDIS_URL, decode_responses=True)
    try:
        vk_id = uuid.uuid4()
        vk_hash = f"testhash_{vk_id.hex}"
        hydrated_calls = 0

        async def _hydrate(_vk_id: uuid.UUID) -> tuple[int, int]:
            nonlocal hydrated_calls
            hydrated_calls += 1
            return 0, 0

        bm = BudgetManager(r, hydrate_fn=_hydrate)

        # 20 parallel calls each reserving 1_000_000 microcents ($0.01) against $0.05 (5_000_000) daily cap
        results = await asyncio.gather(
            *[
                bm.reserve(vk_id, vk_hash, est_microcents=1_000_000, daily_cap=5_000_000, monthly_cap=50_000_000)
                for _ in range(20)
            ]
        )
        allowed = [res for res in results if res.allowed]
        blocked = [res for res in results if not res.allowed]
        assert len(allowed) == 5
        assert len(blocked) == 15
        assert hydrated_calls >= 1

        # Reconcile actual=400_000 (refund 600_000) -> allows 1 more 500_000 call
        await bm.reconcile(vk_id, reserved=1_000_000, actual=400_000)
        after_refund = await bm.reserve(vk_id, vk_hash, est_microcents=500_000, daily_cap=5_000_000, monthly_cap=50_000_000)
        assert after_refund.allowed is True

        # Revoked key rejected atomically inside Lua
        await r.set(f"brm:revoked:{vk_hash}", "1")
        rev_res = await bm.reserve(vk_id, vk_hash, est_microcents=100, daily_cap=5_000_000, monthly_cap=50_000_000)
        assert rev_res.allowed is False
        assert rev_res.reason == "KEY_REVOKED"

        # Loop detector (calls 1..6 pass, 7th returns False)
        ld = LoopDetector(r)
        for i in range(6):
            assert await ld.check_and_record(vk_id, "sess-1", "repeat-sig", max_repeats=6, window_s=20) is True
        assert await ld.check_and_record(vk_id, "sess-1", "repeat-sig", max_repeats=6, window_s=20) is False
        # Without explicit session_id, fallback key still blocks tight loop
        for i in range(6):
            assert await ld.check_and_record(vk_id, None, "no-sess-sig", fallback_ctx="sys:1.2.3.4", max_repeats=6, window_s=20) is True
        assert await ld.check_and_record(vk_id, None, "no-sess-sig", fallback_ctx="sys:1.2.3.4", max_repeats=6, window_s=20) is False
    finally:
        await r.aclose()


@pytest.mark.asyncio
async def test_proxy_blocks_loop_and_budget_with_429() -> None:
    if not await _redis_available():
        pytest.skip("Valkey not reachable on 127.0.0.1:6379")

    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_pem = priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    priv_pem = priv.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())

    r = aioredis.from_url(REDIS_URL, decode_responses=True)
    mock_app = create_mock_llm_app()
    t_id, v_id, vk_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    raw_vk = f"brm_vk_{uuid.uuid4().hex}"
    store = ProxyStore()
    store.seed_vault_key(v_id, t_id, "mock", "http://mock-llm/v1", encrypt_upstream_key(pub_pem, t_id, v_id, 1, "sk-123456"))
    store.seed_virtual_key(
        raw_vk,
        PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=vk_id,
            custody_mode="ENVELOPE_VAULT",
            daily_cap_microcents=50_000_000,
            monthly_cap_microcents=500_000_000,
            loop_max_repeats=3,
            loop_window_seconds=20,
            routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(v_id), "model": "mock-gpt-4o"}},
        ),
    )

    proxy_app = create_proxy_app(
        kek_priv_pem=priv_pem,
        store=store,
        upstream_client=httpx.AsyncClient(transport=httpx.ASGITransport(app=mock_app)),
        redis_client=r,
    )
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=proxy_app), base_url="http://proxy") as client:
            for _ in range(3):
                ok = await client.post(
                    "/v1/chat/completions",
                    json={"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "Loop me"}]},
                    headers={"Authorization": f"Bearer {raw_vk}", "X-Brim-Session-Id": "agent-loop-1"},
                )
                assert ok.status_code == 200
            blocked = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "Loop me"}]},
                headers={"Authorization": f"Bearer {raw_vk}", "X-Brim-Session-Id": "agent-loop-1"},
            )
            assert blocked.status_code == 429
            assert blocked.json()["code"] == "LOOP_DETECTED"
    finally:
        await r.aclose()


@pytest.mark.asyncio
async def test_proxy_budget_exceeded_429_and_upstream_error_releases_reservation() -> None:
    if not await _redis_available():
        pytest.skip("Valkey not reachable on 127.0.0.1:6379")

    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_pem = priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    priv_pem = priv.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())

    r = aioredis.from_url(REDIS_URL, decode_responses=True)
    mock_app = create_mock_llm_app()
    t_id, v_id, vk_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    raw_vk = f"brm_vk_{uuid.uuid4().hex}"
    store = ProxyStore()
    store.seed_vault_key(v_id, t_id, "mock", "http://mock-llm/v1", encrypt_upstream_key(pub_pem, t_id, v_id, 1, "sk-123456"))
    store.seed_virtual_key(
        raw_vk,
        PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=vk_id,
            custody_mode="ENVELOPE_VAULT",
            daily_cap_microcents=100_000,
            monthly_cap_microcents=50_000_000,
            routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(v_id), "model": "mock-gpt-4o"}},
        ),
    )
    proxy_app = create_proxy_app(
        kek_priv_pem=priv_pem,
        store=store,
        upstream_client=httpx.AsyncClient(transport=httpx.ASGITransport(app=mock_app)),
        redis_client=r,
    )
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=proxy_app), base_url="http://proxy") as client:
            # 1. Upstream 503 releases full reservation back to 1_000_000
            mock_app.state.fault_status = 503
            err = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "max_tokens": 100, "messages": [{"role": "user", "content": "hi"}]},
                headers={"Authorization": f"Bearer {raw_vk}"},
            )
            assert err.status_code == 503
            assert int(err.headers["X-Brim-Budget-Remaining-Microcents"]) == 100_000

            # 2. Request whose estimated reservation exceeds remaining 100_000 -> 429 BUDGET_EXCEEDED
            mock_app.state.fault_status = None
            over = await client.post(
                "/v1/chat/completions",
                json={"model": "mock-gpt-4o", "max_tokens": 4096, "messages": [{"role": "user", "content": "hello"}]},
                headers={"Authorization": f"Bearer {raw_vk}"},
            )
            assert over.status_code == 429
            assert over.json()["code"] == "BUDGET_EXCEEDED"
    finally:
        await r.aclose()
