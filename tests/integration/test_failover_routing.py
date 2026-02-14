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

