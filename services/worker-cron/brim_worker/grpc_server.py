from collections.abc import AsyncIterator
import os
from typing import Any

import grpc
from grpc_health.v1 import health_pb2, health_pb2_grpc
from grpc_health.v1.health import aio as health_aio
from prometheus_client import Counter
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from brim_shared.grpc_auth import HmacServerInterceptor
from brim_shared.proto import internal_pb2, internal_pb2_grpc
from brim_worker.consumer import OutboxHandler, drain_outbox_once
from brim_worker.rollups import ensure_mongo_indexes, ingest_usage_events

GRPC_BATCHES_COUNTER = Counter(
    "brim_worker_grpc_batches_total",
    "Total gRPC UsageBatch frames ingested by this worker replica",
    ["worker_instance"],
)


class TelemetryIngestServicer(internal_pb2_grpc.TelemetryIngestServiceServicer):
    def __init__(self, mongo_db: Any, instance_id: str = "worker-1") -> None:
        self._db = mongo_db
        self._instance_id = instance_id

    async def StreamUsageEvents(
        self,
        request_iterator: AsyncIterator[internal_pb2.UsageBatch],
        context: grpc.aio.ServicerContext,
    ) -> internal_pb2.IngestAck:
        accepted = 0
        dedup = 0
        async for batch in request_iterator:
            GRPC_BATCHES_COUNTER.labels(worker_instance=self._instance_id).inc()
            events = [
                {
                    "id": ev.id,
                    "tenant_id": ev.tenant_id,
                    "virtual_key_id": ev.virtual_key_id,
                    "provider": ev.provider,
                    "model": ev.model,
                    "cache_status": ev.cache_status,
                    "guardrail_action": ev.guardrail_action,
                    "prompt_tokens": ev.prompt_tokens,
                    "completion_tokens": ev.completion_tokens,
                    "cost_microcents": ev.cost_microcents,
                    "saved_microcents": ev.saved_microcents,
                    "gateway_overhead_ms": ev.gateway_overhead_ms,
                    "created_at_unix_ms": ev.created_at_unix_ms,
                }
                for ev in batch.events
            ]
            a, d = await ingest_usage_events(self._db, events)
            accepted += a
            dedup += d
        return internal_pb2.IngestAck(accepted_count=accepted, deduplicated_count=dedup)


class WorkerControlServicer(internal_pb2_grpc.WorkerControlServiceServicer):
    def __init__(
        self,
        pg_session_factory: async_sessionmaker[AsyncSession] | None,
        cron_runner: Any = None,
        outbox_handlers: dict[str, OutboxHandler] | None = None,
    ) -> None:
        self._pg_sm = pg_session_factory
        self._cron_runner = cron_runner
        self._handlers = outbox_handlers

    async def Wakeup(
        self,
        request: internal_pb2.WakeupRequest,
        context: grpc.aio.ServicerContext,
    ) -> internal_pb2.Ack:
        if self._pg_sm is not None:
            await drain_outbox_once(self._pg_sm, handlers=self._handlers)
        return internal_pb2.Ack(ok=True)

    async def CronTick(
        self,
        request: internal_pb2.CronTickRequest,
        context: grpc.aio.ServicerContext,
    ) -> internal_pb2.CronTickResponse:
        if self._cron_runner is not None:
            executed, token = await self._cron_runner(request.job_name, request.force)
            return internal_pb2.CronTickResponse(executed=executed, fencing_token=token)
        return internal_pb2.CronTickResponse(executed=False, fencing_token=0)


async def serve_grpc_in_process(
    mongo_db: Any,
    pg_session_factory: async_sessionmaker[AsyncSession] | None,
    internal_secret: str,
    cron_runner: Any = None,
    outbox_handlers: dict[str, OutboxHandler] | None = None,
    redis_client: Any = None,
    bind_addr: str = "127.0.0.1:0",
    instance_id: str | None = None,
) -> tuple[grpc.aio.Server, int]:
    await ensure_mongo_indexes(mongo_db)
    inst = instance_id or os.environ.get("BRIM_WORKER_INSTANCE", "worker-1")
    server = grpc.aio.server(interceptors=[HmacServerInterceptor(internal_secret, redis_client=redis_client)])
    internal_pb2_grpc.add_TelemetryIngestServiceServicer_to_server(
        TelemetryIngestServicer(mongo_db, instance_id=inst), server
    )
    internal_pb2_grpc.add_WorkerControlServiceServicer_to_server(
        WorkerControlServicer(pg_session_factory, cron_runner, outbox_handlers), server
    )
    health_servicer = health_aio.HealthServicer()
    health_pb2_grpc.add_HealthServicer_to_server(health_servicer, server)
    for svc in ("", "brim.v1.TelemetryIngestService", "brim.v1.WorkerControlService"):
        await health_servicer.set(svc, health_pb2.HealthCheckResponse.SERVING)
    port = server.add_insecure_port(bind_addr)
    await server.start()
    return server, port
