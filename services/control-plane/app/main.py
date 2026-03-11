import os
from typing import Any

from fastapi import FastAPI

from app.auth.jwt_rbac import build_dev_auth_router, generate_dev_jwks
from app.routes import byoc, ci_simulate, rag_explainer, tenants, usage, vault
from app.store import InMemoryStore
from brim_proxy.cache.embedder import LocalEmbedder
from brim_shared.errors import register_exception_handlers
from brim_shared.telemetry import setup_telemetry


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

    app = FastAPI(title="Brim Control Plane", version="0.1.0")
    setup_telemetry(app, "control-plane")
    register_exception_handlers(app)

    if env == "local" and dev_auth:
        priv_pem, pub_pem = generate_dev_jwks()
        app.state.jwt_pub_pem = jwt_pub_pem or pub_pem
        app.state.jwt_issuer = jwt_issuer or "brim-local"
        app.include_router(build_dev_auth_router(priv_pem))
    else:
        app.state.jwt_pub_pem = jwt_pub_pem or os.environ.get("BRIM_JWT_PUBLIC_PEM", "").encode()
        app.state.jwt_issuer = jwt_issuer or os.environ.get("BRIM_JWT_ISSUER", "https://auth.brim.dev")

    app.state.app_env = env
    app.state.kek_pub_pem = kek_pub_pem if kek_pub_pem is not None else os.environ.get("BRIM_KEK_PUBLIC_PEM", "").encode()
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

    app.include_router(tenants.router)
    app.include_router(vault.router)
    app.include_router(byoc.router)
    app.include_router(usage.router)
    app.include_router(ci_simulate.router)
    app.include_router(rag_explainer.router)
    return app


app = create_app()
