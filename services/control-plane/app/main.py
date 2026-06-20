from contextlib import asynccontextmanager
import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI

from app.auth.jwt_rbac import build_dev_auth_router, generate_dev_jwks
from app.persistence import ensure_signing_keys, hydrate_store_from_pg
from app.routes import auth, byoc, ci_simulate, rag_explainer, tenants, usage, vault
from app.store import InMemoryStore
from brim_proxy.cache.embedder import LocalEmbedder
from brim_shared.db import make_async_engine, make_sessionmaker
from brim_shared.errors import register_exception_handlers
from brim_shared.telemetry import setup_telemetry


def _load_kek_pub_pem(explicit: bytes | None, env: str) -> bytes:
    if explicit is not None:
        return explicit
    raw = os.environ.get("BRIM_KEK_PUBLIC_PEM", "")
    if raw:
        return raw.encode()
    path = os.environ.get("BRIM_KEK_PUBLIC_PATH", "")
    if path and Path(path).exists():
        return Path(path).read_bytes()
    if env == "local" and os.environ.get("BRIM_DEV_EPHEMERAL_KEK", "").lower() == "true":
        _, pub_pem = generate_dev_jwks()
        return pub_pem
    return b""


def create_app(
    app_env: str | None = None,
    dev_auth_enabled: bool | None = None,
    kek_pub_pem: bytes | None = None,
    jwt_pub_pem: bytes | None = None,
    jwt_issuer: str | None = None,
    redis_client: Any = None,
    mongo_db: Any = None,
    pg_session_factory: Any = None,
    system_llm_fn: Any = None,
) -> FastAPI:
    env = app_env or os.environ.get("APP_ENV", "production")
    dev_auth = (
        dev_auth_enabled
        if dev_auth_enabled is not None
        else (os.environ.get("DEV_AUTH_ENABLED", "false").lower() == "true")
    )

    if env == "production" and dev_auth:
        raise RuntimeError("DEV_AUTH_ENABLED cannot be true when APP_ENV=production")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine = None
        mongo_client = None
        owned_redis = None
        db_url = os.environ.get("BRIM_DATABASE_URL", "")
        if app.state.pg_session_factory is None and db_url:
            engine = make_async_engine(db_url)
            app.state.pg_session_factory = make_sessionmaker(engine)
        redis_url = os.environ.get("BRIM_REDIS_URL", "")
        if app.state.redis is None and redis_url:
            import redis.asyncio as aioredis

            owned_redis = aioredis.from_url(redis_url, decode_responses=True)
            app.state.redis = owned_redis
        mongo_url = os.environ.get("BRIM_MONGO_URL", "")
        if app.state.mongo_db is None and mongo_url:
            from pymongo import AsyncMongoClient

            mongo_client = AsyncMongoClient(mongo_url)
            app.state.mongo_db = mongo_client[os.environ.get("BRIM_MONGO_DB", "brim_telemetry")]

        # Load persistent RS256 JWKS from PostgreSQL (unless explicitly overridden) and hydrate state.
        if app.state.pg_session_factory is not None:
            if not os.environ.get("BRIM_JWT_PRIVATE_PEM") and jwt_pub_pem is None:
                persisted = await ensure_signing_keys(app.state.pg_session_factory)
                if persisted is not None:
                    app.state.jwt_priv_pem, app.state.jwt_pub_pem = persisted
            await hydrate_store_from_pg(app.state.pg_session_factory, app.state.store)

        try:
            yield
        finally:
            if owned_redis is not None:
                await owned_redis.aclose()
            if mongo_client is not None:
                await mongo_client.close()
            if engine is not None:
                await engine.dispose()

    app = FastAPI(
        title="Brim Control Plane",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if env == "production" else "/docs",
        redoc_url=None if env == "production" else "/redoc",
        openapi_url=None if env == "production" else "/openapi.json",
    )
    setup_telemetry(app, "control-plane")
    register_exception_handlers(app)

    if env == "local" and dev_auth:
        priv_pem, pub_pem = generate_dev_jwks()
        app.state.jwt_priv_pem = priv_pem
        app.state.jwt_pub_pem = jwt_pub_pem or pub_pem
        app.state.jwt_issuer = jwt_issuer or "brim-local"
        app.include_router(build_dev_auth_router(priv_pem))
    else:
        priv_env = os.environ.get("BRIM_JWT_PRIVATE_PEM", "").encode()
        if not priv_env and env == "local":
            priv_pem, pub_pem = generate_dev_jwks()
            app.state.jwt_priv_pem = priv_pem
            app.state.jwt_pub_pem = jwt_pub_pem or pub_pem
        else:
            app.state.jwt_priv_pem = priv_env
            app.state.jwt_pub_pem = jwt_pub_pem or os.environ.get("BRIM_JWT_PUBLIC_PEM", "").encode()
        app.state.jwt_issuer = jwt_issuer or os.environ.get("BRIM_JWT_ISSUER", "https://auth.brim.dev")

    app.state.app_env = env
    app.state.kek_pub_pem = _load_kek_pub_pem(kek_pub_pem, env)
    app.state.redis = redis_client
    app.state.mongo_db = mongo_db
    app.state.pg_session_factory = pg_session_factory
    app.state.system_llm_fn = system_llm_fn
    app.state.embedder = LocalEmbedder()
    app.state.store = InMemoryStore()

    @app.get("/health/live")
    async def health_live() -> dict[str, str]:
        return {"status": "alive"}

    @app.get("/health/ready")
    async def health_ready() -> dict[str, str]:
        return {"status": "ready"}

    app.include_router(auth.router)
    app.include_router(tenants.router)
    app.include_router(vault.router)
    app.include_router(byoc.router)
    app.include_router(usage.router)
    app.include_router(ci_simulate.router)
    app.include_router(rag_explainer.router)
    return app


app = create_app()
