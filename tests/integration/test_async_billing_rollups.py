import os
import time
import uuid

import httpx
import grpc
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from pymongo import AsyncMongoClient
from sqlalchemy import text

from app.main import create_app
from brim_proxy.telemetry.usage_sink import UsageSink
from brim_shared.db import make_async_engine, make_sessionmaker
from brim_shared.grpc_auth import sign_grpc_metadata
from brim_worker.grpc_server import serve_grpc_in_process

MONGO_URL = os.environ.get("BRIM_MONGO_URL", "mongodb://127.0.0.1:27018")
ADMIN_URL = os.environ.get("BRIM_PG_ADMIN_URL", "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim")


async def _mongo_available() -> bool:
    client = AsyncMongoClient(MONGO_URL, serverSelectionTimeoutMS=1500)
    try:
        await client.admin.command("ping")
        return True
    except Exception:
        return False
    finally:
        await client.close()


@pytest.mark.asyncio
async def test_grpc_usage_streaming_dedup_mongo_and_byoc_usage() -> None:
    if not await _mongo_available():
        pytest.skip("MongoDB not reachable on 127.0.0.1:27018")

    mongo = AsyncMongoClient(MONGO_URL)
    db = mongo["brim_test_" + uuid.uuid4().hex[:6]]
    pg_eng = make_async_engine(ADMIN_URL)
    pg_sm = make_sessionmaker(pg_eng)
    secret = "internal-grpc-secret"

    server, port = await serve_grpc_in_process(mongo_db=db, pg_session_factory=pg_sm, internal_secret=secret)
    try:
        channel = grpc.aio.insecure_channel(f"127.0.0.1:{port}")
        # 1. Missing/tampered HMAC metadata rejected with UNAUTHENTICATED
        from brim_shared.proto import internal_pb2, internal_pb2_grpc

        stub = internal_pb2_grpc.WorkerControlServiceStub(channel)
        with pytest.raises(grpc.aio.AioRpcError) as exc:
            await stub.Wakeup(internal_pb2.WakeupRequest(source="test", request_id="r1"))
        assert exc.value.code() == grpc.StatusCode.UNAUTHENTICATED

        # 2. Valid HMAC client-stream via UsageSink flushes + deduplicates cleanly into MongoDB
        t_id = str(uuid.uuid4())
        vk_id = str(uuid.uuid4())
        ev_id = str(uuid.uuid4())
        sink = UsageSink(grpc_target=f"127.0.0.1:{port}", internal_secret=secret)
        ev = {
            "id": ev_id,
            "tenant_id": t_id,
            "virtual_key_id": vk_id,
            "provider": "mock",
            "model": "mock-gpt-4o",
            "cache_status": "MISS",
            "guardrail_action": "ALLOWED",
            "prompt_tokens": 20,
            "completion_tokens": 10,
            "cost_microcents": 4000,
            "saved_microcents": 0,
            "gateway_overhead_ms": 8,
            "created_at_unix_ms": int(time.time() * 1000),
        }
        sink.enqueue(ev)
        sink.enqueue(ev)  # duplicate ID in same stream -> must be deduplicated!
        ack = await sink.flush_now()
        assert ack.accepted_count == 1
        assert ack.deduplicated_count == 1

        stored = await db["usage_events"].find_one({"_id": f"{t_id}:{ev_id}"})
        assert stored is not None
        assert stored["cost_microcents"] == 4000

        # 2b. Cross-tenant same event_id MUST NOT collide or drop Tenant B's telemetry
        t2_id = str(uuid.uuid4())
        sink.enqueue({**ev, "tenant_id": t2_id})
        ack2 = await sink.flush_now()
        assert ack2.accepted_count == 1
        assert await db["usage_events"].find_one({"_id": f"{t2_id}:{ev_id}"}) is not None
        await sink.aclose()

        # 3. Wakeup RPC with valid method-bound HMAC succeeds; replaying same metadata MUST fail UNAUTHENTICATED
        meta = sign_grpc_metadata(secret, method="/brim.v1.WorkerControlService/Wakeup")
        w_ack = await stub.Wakeup(internal_pb2.WakeupRequest(source="ci", request_id="r2"), metadata=meta)
        assert w_ack.ok is True
        with pytest.raises(grpc.aio.AioRpcError) as replay_exc:
            await stub.Wakeup(internal_pb2.WakeupRequest(source="ci", request_id="r2"), metadata=meta)
        assert replay_exc.value.code() == grpc.StatusCode.UNAUTHENTICATED
        await channel.close()

        # 4. Control-plane BYOC usage ingest + GET /api/v1/usage/events
        priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        pub_pem = priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
        cp_app = create_app(app_env="local", dev_auth_enabled=True, kek_pub_pem=pub_pem, mongo_db=db)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=cp_app), base_url="http://cp") as cp:
            tok = (await cp.post("/dev/token", json={"email": "fin@acme.io", "role": "ADMIN"})).json()["access_token"]
            tid = (
                await cp.post(
                    "/api/v1/tenants",
                    json={"slug": f"byoc-{uuid.uuid4().hex[:5]}", "name": "BYOC Org", "custody_mode": "BYOC_SELF_HOSTED"},
                    headers={"Authorization": f"Bearer {tok}", "Idempotency-Key": str(uuid.uuid4())},
                )
            ).json()["id"]
            t_tok = (
                await cp.post("/dev/token", json={"email": "fin@acme.io", "role": "ADMIN", "tenant_id": tid})
            ).json()["access_token"]

            byoc_ev_id = str(uuid.uuid4())
            r_byoc = await cp.post(
                "/api/v1/byoc/usage",
                json={"events": [{**ev, "id": byoc_ev_id, "tenant_id": tid}]},
                headers={"Authorization": f"Bearer {t_tok}", "Idempotency-Key": str(uuid.uuid4())},
            )
            assert r_byoc.status_code == 202
            assert r_byoc.json()["accepted"] == 1

            r_list = await cp.get("/api/v1/usage/events", headers={"Authorization": f"Bearer {t_tok}"})
            assert r_list.status_code == 200
            assert any(item["event_id"] == byoc_ev_id for item in r_list.json()["events"])

            r_sum = await cp.get("/api/v1/usage/summary?group_by=model", headers={"Authorization": f"Bearer {t_tok}"})
            assert r_sum.status_code == 200
            assert r_sum.json()["rollups"][0]["group"] == "mock-gpt-4o"
            assert r_sum.json()["rollups"][0]["total_cost_microcents"] == 4000
    finally:
        await server.stop(0)
        await pg_eng.dispose()
        await mongo.drop_database(db.name)
        await mongo.close()
