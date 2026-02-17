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
