from collections.abc import AsyncIterator
from typing import Any

import grpc
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from brim_shared.grpc_auth import HmacServerInterceptor
from brim_shared.proto import internal_pb2, internal_pb2_grpc
from brim_worker.consumer import OutboxHandler, drain_outbox_once
from brim_worker.rollups import ensure_mongo_indexes, ingest_usage_events


class TelemetryIngestServicer(internal_pb2_grpc.TelemetryIngestServiceServicer):
    def __init__(self, mongo_db: Any) -> None:
        self._db = mongo_db

    async def StreamUsageEvents(
        self,
        request_iterator: AsyncIterator[internal_pb2.UsageBatch],
        context: grpc.aio.ServicerContext,
    ) -> internal_pb2.IngestAck:
        accepted = 0
        dedup = 0
        async for batch in request_iterator:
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
