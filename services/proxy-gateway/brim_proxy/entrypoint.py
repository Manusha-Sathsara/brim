import os
from pathlib import Path
import uuid

import redis.asyncio as aioredis

from app.auth.jwt_rbac import generate_dev_jwks
from app.vault.envelope import encrypt_upstream_key
from brim_proxy.cache.embedder import LocalEmbedder
from brim_proxy.cache.semantic_cache import SemanticCacheManager
from brim_proxy.main import create_proxy_app
from brim_proxy.store import PolicyRecord, ProxyStore
from brim_proxy.telemetry.usage_sink import UsageSink
from brim_shared.db import make_async_engine, make_sessionmaker

_DEMO_TENANT_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")
_DEMO_VAULT_ID = uuid.UUID("22222222-2222-2222-2222-222222222222")
_DEMO_VK_ID = uuid.UUID("33333333-3333-3333-3333-333333333333")


def _load_kek_pair() -> tuple[bytes, bytes]:
    priv_raw = os.environ.get("BRIM_KEK_PRIVATE_PEM", "")
    pub_raw = os.environ.get("BRIM_KEK_PUBLIC_PEM", "")
    if priv_raw:
        return priv_raw.encode(), pub_raw.encode()
    priv_path = os.environ.get("BRIM_KEK_PRIVATE_PATH", "")
    pub_path = os.environ.get("BRIM_KEK_PUBLIC_PATH", "")
    if priv_path and Path(priv_path).exists():
        pub_bytes = Path(pub_path).read_bytes() if (pub_path and Path(pub_path).exists()) else b""
        return Path(priv_path).read_bytes(), pub_bytes
    return generate_dev_jwks()


def build_runtime_proxy_app():
    kek_priv, kek_pub = _load_kek_pair()
    redis_url = os.environ.get("BRIM_REDIS_URL", "")
    redis_client = aioredis.from_url(redis_url, decode_responses=True) if redis_url else None

    db_url = os.environ.get("BRIM_DATABASE_URL", "")
    cache_manager = None
    if db_url and redis_client is not None:
        pg_sm = make_sessionmaker(make_async_engine(db_url))
        cache_manager = SemanticCacheManager(
            redis_client=redis_client,
            db_session_factory=pg_sm,
            embedder=LocalEmbedder(),
        )

    store = ProxyStore()
    if os.environ.get("BRIM_SEED_DEMO", "false").lower() == "true" and kek_pub:
        upstream_url = os.environ.get("BRIM_DEMO_UPSTREAM_URL", "http://mock-llm:8090/v1")
        wrapped = encrypt_upstream_key(
            kek_pub, tenant_id=_DEMO_TENANT_ID, key_id=_DEMO_VAULT_ID, version=1, plaintext="sk-demo-upstream"
        )
        store.seed_vault_key(_DEMO_VAULT_ID, _DEMO_TENANT_ID, "mock", upstream_url, wrapped)
        store.seed_virtual_key(
            "brm_vk_demo",
            PolicyRecord(
                tenant_id=_DEMO_TENANT_ID,
                virtual_key_id=_DEMO_VK_ID,
                custody_mode="ENVELOPE_VAULT",
                daily_cap_microcents=500_000_000,
                monthly_cap_microcents=5_000_000_000,
                routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(_DEMO_VAULT_ID), "model": "mock-gpt-4o"}},
                loop_max_repeats=int(os.environ.get("BRIM_DEMO_LOOP_MAX", "6")),
                loop_window_seconds=int(os.environ.get("BRIM_DEMO_LOOP_WINDOW", "20")),
            ),
        )

    grpc_target = os.environ.get("BRIM_GRPC_TARGET", "")
    internal_secret = os.environ.get("BRIM_INTERNAL_SECRET", "dev-internal-secret")
    usage_sink = UsageSink(grpc_target, internal_secret, batch_size=20) if grpc_target else None

    return create_proxy_app(
        kek_priv_pem=kek_priv,
        store=store,
        redis_client=redis_client,
        cache_manager=cache_manager,
        usage_sink=usage_sink,
    )


app = build_runtime_proxy_app()
