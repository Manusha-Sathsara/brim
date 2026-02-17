import uuid

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app.vault.envelope import encrypt_upstream_key
from brim_mock_llm.main import create_mock_llm_app
from brim_proxy.main import PolicyRecord, ProxyStore, create_proxy_app
from brim_proxy.routing.circuit_breaker import CircuitBreakerRegistry, CircuitState


@pytest.mark.asyncio
async def test_circuit_breaker_trips_and_routes_to_fallback_and_economy_hint() -> None:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_pem = priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    priv_pem = priv.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())

    primary_mock = create_mock_llm_app()
    fallback_mock = create_mock_llm_app()

    async def _multi_upstream(request: httpx.Request) -> httpx.Response:
        target = primary_mock if "primary-llm" in str(request.url) else fallback_mock
        transport = httpx.ASGITransport(app=target)
        async with httpx.AsyncClient(transport=transport, base_url=f"http://{request.url.host}") as c:
            return await c.request(request.method, request.url.path, content=request.content, headers=dict(request.headers))

    t_id = uuid.uuid4()
    v_prim, v_econ, v_fb = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    vk_raw = "brm_vk_failover_test"
    store = ProxyStore()
    store.seed_vault_key(v_prim, t_id, "openai", "http://primary-llm/v1", encrypt_upstream_key(pub_pem, t_id, v_prim, 1, "sk-p"))
    store.seed_vault_key(v_econ, t_id, "groq", "http://fallback-llm/v1", encrypt_upstream_key(pub_pem, t_id, v_econ, 1, "sk-e"))
    store.seed_vault_key(v_fb, t_id, "gemini", "http://fallback-llm/v1", encrypt_upstream_key(pub_pem, t_id, v_fb, 1, "sk-f"))
    store.seed_virtual_key(
        vk_raw,
        PolicyRecord(
            tenant_id=t_id,
            virtual_key_id=uuid.uuid4(),
            custody_mode="ENVELOPE_VAULT",
            daily_cap_microcents=100_000_000,
            monthly_cap_microcents=1_000_000_000,
            routing_policy={
                "mode": "balanced",
                "primary": {"vault_key_id": str(v_prim), "model": "mock-gpt-4o"},
                "economy": {"vault_key_id": str(v_econ), "model": "llama-3.1-8b"},
                "fallbacks": [{"vault_key_id": str(v_fb), "model": "gemini-2.0-flash", "trigger_on": ["429", "5xx", "timeout"]}],
            },
        ),
    )

    breakers = CircuitBreakerRegistry(failure_threshold=3, cooldown_s=30.0)
    proxy_app = create_proxy_app(
        kek_priv_pem=priv_pem,
        store=store,
        upstream_client=httpx.AsyncClient(transport=httpx.MockTransport(_multi_upstream)),
        breaker_registry=breakers,
    )

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=proxy_app), base_url="http://proxy") as client:
        # 1. Economy hint routes directly to groq/llama-3.1-8b
        econ_r = await client.post(
            "/v1/chat/completions",
            json={"messages": [{"role": "user", "content": "ok"}]},
            headers={"Authorization": f"Bearer {vk_raw}", "X-Brim-Route-Hint": "economy"},
        )
        assert econ_r.status_code == 200
        assert econ_r.headers["X-Brim-Provider-Used"] == "groq/llama-3.1-8b"

        # 2. Primary fails 3 times with 429 -> each request transparently fails over to gemini fallback; after 3 failures breaker opens!
        primary_mock.state.fault_status = 429
        for _ in range(3):
            r = await client.post(
                "/v1/chat/completions",
                json={"messages": [{"role": "user", "content": "Need primary"}]},
                headers={"Authorization": f"Bearer {vk_raw}", "X-Brim-Route-Hint": "flagship"},
            )
            assert r.status_code == 200
            assert r.headers["X-Brim-Provider-Used"] == "gemini/gemini-2.0-flash"

        assert breakers.state_of(str(v_prim)) == CircuitState.OPEN

        # 4th call skips primary immediately without even hitting primary_mock
        primary_mock.state.last_seen_auth = ""
        r4 = await client.post(
            "/v1/chat/completions",
            json={"messages": [{"role": "user", "content": "After breaker open"}]},
            headers={"Authorization": f"Bearer {vk_raw}", "X-Brim-Route-Hint": "flagship"},
        )
        assert r4.status_code == 200
        assert primary_mock.state.last_seen_auth == ""


        # 5. Streaming failover when primary breaker is OPEN
        r_stream = await client.post(
            "/v1/chat/completions",
            json={"stream": True, "messages": [{"role": "user", "content": "Stream fallback"}]},
            headers={"Authorization": f"Bearer {vk_raw}", "X-Brim-Route-Hint": "flagship"},
        )
        assert r_stream.status_code == 200
        assert r_stream.headers["X-Brim-Provider-Used"] == "gemini/gemini-2.0-flash"

        # 6. All breakers OPEN -> 503 NO_HEALTHY_UPSTREAM
        for _ in range(3):
            breakers.record_failure(str(v_fb))
        r503 = await client.post(
            "/v1/chat/completions",
            json={"messages": [{"role": "user", "content": "No providers left"}]},
            headers={"Authorization": f"Bearer {vk_raw}", "X-Brim-Route-Hint": "flagship"},
        )
        assert r503.status_code == 503
        assert r503.json()["code"] == "NO_HEALTHY_UPSTREAM"

        # 7. HALF_OPEN recovery -> CLOSED on success
        breakers_fast = CircuitBreakerRegistry(failure_threshold=1, cooldown_s=0.0)
        breakers_fast.record_failure("t1")
        assert breakers_fast.state_of("t1") == CircuitState.HALF_OPEN
        breakers_fast.record_success("t1")
        assert breakers_fast.state_of("t1") == CircuitState.CLOSED
