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
            acquire_cron_lease(sm, job_name, holder_id="worker-b", ttl_s=30),
        )
        winners = [x for x in (r1, r2) if x is not None]
        assert len(winners) == 1
        assert winners[0] >= 1

        # Immediate second tick while lease active must return None
        assert await acquire_cron_lease(sm, job_name, holder_id="worker-c", ttl_s=30) is None

        # Run all 4 cron jobs cleanly against Postgres + Mongo
        summary = await run_all_cron_jobs_once(sm, db, holder_id="worker-a", ttl_s=30)
        assert summary["pricing-catalog-sync"]["executed"] is True
        assert summary["semantic-cache-ttl-prune"]["executed"] is True
        assert summary["budget-window-reconciler"]["executed"] is True
        assert summary["anomaly-digest-and-audit"]["executed"] is True
    finally:
        await mongo.drop_database(db.name)
        await mongo.close()
        await eng.dispose()


@pytest.mark.asyncio
async def test_outbox_dead_letter_and_rls_prune_via_brim_app() -> None:
    if not await _pg_available():
        pytest.skip("Postgres not reachable")

    admin_eng = make_async_engine(ADMIN_URL)
    app_eng = make_async_engine(APP_URL)
    admin_sm = make_sessionmaker(admin_eng)
    app_sm = make_sessionmaker(app_eng)
    tid = uuid.uuid4()
    ev_id = uuid.uuid4()
    try:
        async with admin_sm() as s:
            async with s.begin():
                await s.execute(
                    text("INSERT INTO outbox_events (id, tenant_id, event_type, payload, attempts) VALUES (:id, :tid, 'UNKNOWN_EV', '{}'::jsonb, 4)"),
                    {"id": str(ev_id), "tid": str(tid)},
                )
        # Unhandled event with attempts=4 -> 5th attempt transitions to DEAD_LETTER (never silently DONE!)
        await drain_outbox_once(app_sm, handlers={})
        async with admin_sm() as s:
            status = (await s.execute(text("SELECT status FROM outbox_events WHERE id = :id"), {"id": str(ev_id)})).scalar_one()
            assert status == "DEAD_LETTER"

        # semantic-cache-ttl-prune succeeds via brim_app role using SECURITY DEFINER function
        from brim_worker.cron.jobs import run_cron_job

        res = await run_cron_job("semantic-cache-ttl-prune", app_sm, None, holder_id="app-worker", force=True)
        assert res["executed"] is True
    finally:
        await admin_eng.dispose()
        await app_eng.dispose()
