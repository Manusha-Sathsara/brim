import asyncio
import os
import uuid

import pytest
from pymongo import AsyncMongoClient
from sqlalchemy import text

from brim_shared.db import make_async_engine, make_sessionmaker
from brim_worker.consumer import drain_outbox_once
from brim_worker.cron.jobs import run_all_cron_jobs_once
from brim_worker.cron.scheduler import acquire_cron_lease

ADMIN_URL = os.environ.get("BRIM_PG_ADMIN_URL", "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim")
APP_URL = os.environ.get("BRIM_PG_APP_URL", "postgresql+asyncpg://brim_app:brim_app_password@127.0.0.1:5433/brim")
MONGO_URL = os.environ.get("BRIM_MONGO_URL", "mongodb://127.0.0.1:27018")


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
async def test_distributed_cron_lease_prevents_split_brain_and_runs_jobs() -> None:
    if not await _pg_available():
        pytest.skip("Postgres not reachable")

    eng = make_async_engine(ADMIN_URL)
    sm = make_sessionmaker(eng)
    mongo = AsyncMongoClient(MONGO_URL)
    db = mongo["brim_cron_test_" + uuid.uuid4().hex[:6]]
    job_name = f"test-lease-{uuid.uuid4().hex[:8]}"
    try:
        # 2 concurrent worker replicas race for the exact same cron lease -> strictly 1 winner!
        r1, r2 = await asyncio.gather(
            acquire_cron_lease(sm, job_name, holder_id="worker-a", ttl_s=30),
