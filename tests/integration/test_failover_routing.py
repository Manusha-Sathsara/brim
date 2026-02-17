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
