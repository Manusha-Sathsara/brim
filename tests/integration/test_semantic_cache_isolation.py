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

