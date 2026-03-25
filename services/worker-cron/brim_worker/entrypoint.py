import asyncio
from contextlib import suppress
import os

from fastapi import FastAPI
from pymongo import AsyncMongoClient
import redis.asyncio as aioredis
import uvicorn

from brim_shared.db import make_async_engine, make_sessionmaker
from brim_shared.telemetry import setup_telemetry
from brim_worker.cron.jobs import ALLOWED_CRON_JOBS, run_cron_job
from brim_worker.grpc_server import serve_grpc_in_process


async def main() -> None:
    instance_id = os.environ.get("BRIM_WORKER_INSTANCE", os.environ.get("HOSTNAME", "worker-1"))
    db_url = os.environ["BRIM_DATABASE_URL"]
    redis_url = os.environ["BRIM_REDIS_URL"]
    mongo_url = os.environ["BRIM_MONGO_URL"]
    mongo_db_name = os.environ.get("BRIM_MONGO_DB", "brim_telemetry")
    internal_secret = os.environ["BRIM_INTERNAL_SECRET"]
    grpc_bind = os.environ.get("BRIM_GRPC_BIND", "0.0.0.0:9090")
    metrics_port = int(os.environ.get("BRIM_METRICS_PORT", "9092"))

    engine = make_async_engine(db_url)
    pg_sm = make_sessionmaker(engine)
    redis_client = aioredis.from_url(redis_url, decode_responses=True)
    mongo_client = AsyncMongoClient(mongo_url)
    mongo_db = mongo_client[mongo_db_name]

    async def _cron_runner(job_name: str, force: bool) -> tuple[bool, int]:
        res = await run_cron_job(job_name, pg_sm, mongo_db, holder_id=instance_id, ttl_s=45, force=force)
        return bool(res["executed"]), int(res["fencing_token"])

    grpc_server, _ = await serve_grpc_in_process(
        mongo_db=mongo_db,
        pg_session_factory=pg_sm,
        internal_secret=internal_secret,
        cron_runner=_cron_runner,
        redis_client=redis_client,
        bind_addr=grpc_bind,
        instance_id=instance_id,
    )

    metrics_app = FastAPI(title="Brim Worker Metrics", version="0.1.0")
    setup_telemetry(metrics_app, f"worker-cron-{instance_id}")

    @metrics_app.get("/health/live")
    async def health_live() -> dict[str, str]:
        return {"status": "alive", "instance": instance_id}

    uvi_config = uvicorn.Config(metrics_app, host="0.0.0.0", port=metrics_port, log_level="warning")
    uvi_server = uvicorn.Server(uvi_config)

    async def _cron_loop() -> None:
        while True:
            for job_name in sorted(ALLOWED_CRON_JOBS):
                with suppress(Exception):
                    await run_cron_job(job_name, pg_sm, mongo_db, holder_id=instance_id, ttl_s=45)
            await asyncio.sleep(15)

    cron_task = asyncio.create_task(_cron_loop())
    try:
        await uvi_server.serve()
    finally:
        cron_task.cancel()
        with suppress(asyncio.CancelledError):
            await cron_task
        await grpc_server.stop(grace=3)
        await redis_client.aclose()
        await mongo_client.close()
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
