import os
import uuid

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import text

from app.main import create_app
from brim_shared.db import make_async_engine, make_sessionmaker

ADMIN_URL = os.environ.get("BRIM_PG_ADMIN_URL", "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim")
APP_URL = os.environ.get("BRIM_PG_APP_URL", "postgresql+asyncpg://brim_app:brim_app_password@127.0.0.1:5433/brim")


async def _pg_available() -> bool:
    eng = make_async_engine(ADMIN_URL)
    try:
        async with eng.connect() as c:
            await c.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
    finally:
        await eng.dispose()


@pytest.mark.asyncio
async def test_ci_pr_cost_gate_and_rag_citation_verifier() -> None:
    if not await _pg_available():
        pytest.skip("Postgres not reachable")

    admin_eng = make_async_engine(ADMIN_URL)
    app_eng = make_async_engine(APP_URL)
    admin_sm = make_sessionmaker(admin_eng)
    app_sm = make_sessionmaker(app_eng)

