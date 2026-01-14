import os
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from brim_shared.db import append_audit_log, make_async_engine, make_sessionmaker, tenant_scoped_session

ADMIN_URL = os.environ.get(
    "BRIM_PG_ADMIN_URL",
    "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim",
)
APP_URL = os.environ.get(
    "BRIM_PG_APP_URL",
    "postgresql+asyncpg://brim_app:brim_app_password@127.0.0.1:5433/brim",
)


async def _pg_available() -> bool:
    engine = make_async_engine(ADMIN_URL)
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_force_rls_fail_closed_partitions_and_audit_chain() -> None:
    if not await _pg_available():
        pytest.skip("Postgres pgvector container not running on 127.0.0.1:5433 (start docker-compose.dev.yml)")

    admin_engine = make_async_engine(ADMIN_URL)
    app_engine = make_async_engine(APP_URL)
    admin_sm = make_sessionmaker(admin_engine)
    app_sm = make_sessionmaker(app_engine)

    t1, t2 = uuid.uuid4(), uuid.uuid4()
    try:
        async with admin_sm() as s:
            async with s.begin():
                await s.execute(
                    text("INSERT INTO tenants (id, slug, name) VALUES (:id1, :s1, 'Org1'), (:id2, :s2, 'Org2')"),
                    {"id1": str(t1), "s1": f"org1-{t1.hex[:6]}", "id2": str(t2), "s2": f"org2-{t2.hex[:6]}"},
                )

        # Fail-closed check: querying without app.current_tenant returns 0 rows
        async with app_sm() as s:
            rows = (await s.execute(text("SELECT * FROM audit_logs"))).all()
            assert rows == []

        # Tenant isolation + per-tenant hash chain
        async with tenant_scoped_session(app_sm, t1) as s1:
            seq1, h1 = await append_audit_log(s1, t1, None, "KEY_CREATED", {"label": "openai"})
            assert seq1 == 1
            assert len(h1) == 64

        async with tenant_scoped_session(app_sm, t2) as s2:
            rows_t2 = (await s2.execute(text("SELECT * FROM audit_logs"))).all()
            assert rows_t2 == []
            seq_t2, _ = await append_audit_log(s2, t2, None, "KEY_CREATED", {"label": "groq"})
            assert seq_t2 == 1

        # Immutability trigger blocks UPDATE even from admin role
        with pytest.raises(Exception, match="append-only"):
            async with admin_sm() as s:
                async with s.begin():
                    await s.execute(text("UPDATE audit_logs SET action = 'TAMPERED'"))
    finally:
        await admin_engine.dispose()
        await app_engine.dispose()
