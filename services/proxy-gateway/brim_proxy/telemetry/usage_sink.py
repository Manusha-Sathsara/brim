import os
import time
from collections import deque
from typing import Any

import grpc

from brim_shared.grpc_auth import sign_grpc_metadata
from brim_shared.proto import internal_pb2, internal_pb2_grpc

_STREAM_METHOD = "/brim.v1.TelemetryIngestService/StreamUsageEvents"


class UsageSink:
    """Bounded buffered telemetry sink reusing a persistent HTTP/2 gRPC channel."""

    def __init__(
        self,
        grpc_target: str,
        internal_secret: str,
        batch_size: int = 100,
        max_buffer_size: int = 10_000,
        use_tls: bool | None = None,
    ) -> None:
        self._target = grpc_target
        self._secret = internal_secret
        self._batch_size = batch_size
        self._use_tls = (
            use_tls
            if use_tls is not None
            else (os.environ.get("BRIM_GRPC_TLS", "").lower() == "true" or grpc_target.endswith(":443"))
        )
        self._buffer: deque[dict[str, Any]] = deque(maxlen=max_buffer_size)
        self._channel: grpc.aio.Channel | None = None
        self._stub: internal_pb2_grpc.TelemetryIngestServiceStub | None = None

    def enqueue(self, event: dict[str, Any]) -> None:
        self._buffer.append(event)

    def _get_stub(self) -> internal_pb2_grpc.TelemetryIngestServiceStub:
        if self._channel is None or self._stub is None:
            if self._use_tls:
                self._channel = grpc.aio.secure_channel(self._target, grpc.ssl_channel_credentials())
            else:
                self._channel = grpc.aio.insecure_channel(self._target)
            self._stub = internal_pb2_grpc.TelemetryIngestServiceStub(self._channel)
        return self._stub

    async def aclose(self) -> None:
        if self._channel is not None:
            await self._channel.close()
            self._channel = None
            self._stub = None

    async def flush_now(self) -> internal_pb2.IngestAck:
        if not self._buffer:
            return internal_pb2.IngestAck(accepted_count=0, deduplicated_count=0)

        batch_items = [self._buffer[i] for i in range(min(self._batch_size, len(self._buffer)))]
        events = [
            internal_pb2.UsageEvent(
                id=str(ev["id"]),
                tenant_id=str(ev["tenant_id"]),
                virtual_key_id=str(ev["virtual_key_id"]),
                provider=str(ev.get("provider", "mock")),
                model=str(ev.get("model", "")),
                cache_status=str(ev.get("cache_status", "MISS")),
                guardrail_action=str(ev.get("guardrail_action", "ALLOWED")),
                prompt_tokens=int(ev.get("prompt_tokens", 0)),
                completion_tokens=int(ev.get("completion_tokens", 0)),
                cost_microcents=int(ev.get("cost_microcents", 0)),
                saved_microcents=int(ev.get("saved_microcents", 0)),
                gateway_overhead_ms=int(ev.get("gateway_overhead_ms", 0)),
                created_at_unix_ms=int(ev.get("created_at_unix_ms") or time.time() * 1000),
            )
            for ev in batch_items
        ]

        async def _batch_iter():
            yield internal_pb2.UsageBatch(events=events)

        stub = self._get_stub()
        ack = await stub.StreamUsageEvents(
            _batch_iter(),
            metadata=sign_grpc_metadata(self._secret, method=_STREAM_METHOD),
            timeout=5.0,
        )
        for _ in range(len(batch_items)):
            if self._buffer:
                self._buffer.popleft()
        return ack
