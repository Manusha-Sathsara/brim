import asyncio
import os
import subprocess
import time
import uuid

import grpc
import httpx
import pytest
import redis.asyncio as aioredis

from brim_shared.grpc_auth import sign_grpc_metadata
from brim_shared.proto import internal_pb2, internal_pb2_grpc

pytestmark = pytest.mark.skipif(
    os.environ.get("BRIM_CHAOS", "0") != "1",
    reason="Chaos tests require live Docker Compose stack (set BRIM_CHAOS=1).",
)

GATEWAY_BASE = os.environ.get("BRIM_CHAOS_GATEWAY", "http://127.0.0.1:8000")
GRPC_LB_TARGET = os.environ.get("BRIM_CHAOS_GRPC", "127.0.0.1:9091")
PROMETHEUS_URL = os.environ.get("BRIM_CHAOS_PROM", "http://127.0.0.1:9090")
INTERNAL_SECRET = os.environ.get("BRIM_INTERNAL_SECRET", "brim-dev-internal-secret-change-me")


@pytest.mark.asyncio
async def test_chaos_loop_storm_returns_429_fast() -> None:
    """Calls 1..6 succeed, call 7+ returns 429 LOOP_DETECTED through live Traefik LB."""
    redis_client = aioredis.from_url("redis://127.0.0.1:6379/0", decode_responses=True)
    try:
        # Reset demo virtual-key loop/budget state cleanly before loop burst
        keys = await redis_client.keys("brm:*")
        if keys:
            await redis_client.delete(*keys)
    finally:
        await redis_client.aclose()

    prompt = f"Loop storm unique prompt {uuid.uuid4()}"
    headers = {"Authorization": "Bearer brm_vk_demo", "X-Brim-Cache": "bypass"}
    payload = {"model": "mock-gpt-4o", "messages": [{"role": "user", "content": prompt}]}

    statuses: list[int] = []
    block_latencies_ms: list[float] = []
    async with httpx.AsyncClient(timeout=30.0) as client:
        # Ensure Traefik route and gateway workers are warm before timing loop blocks
        warm = await client.get(f"{GATEWAY_BASE}/v1/chat/completions", timeout=5.0)
        assert warm.status_code in (401, 405)
        for _ in range(10):
            t0 = time.perf_counter()
            r = await client.post(f"{GATEWAY_BASE}/v1/chat/completions", json=payload, headers=headers)
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            statuses.append(r.status_code)
            if r.status_code == 429:
                block_latencies_ms.append(elapsed_ms)

    assert statuses[:6] == [200] * 6
    assert all(s == 429 for s in statuses[6:])
    assert block_latencies_ms and min(block_latencies_ms) < 100.0


@pytest.mark.asyncio
async def test_chaos_traefik_h2c_grpc_distributes_across_worker_replicas() -> None:
    """Single HTTP/2 channel to Traefik :9091 distributes UsageBatch RPCs across both worker-cron replicas."""
    method = "/brim.v1.TelemetryIngestService/StreamUsageEvents"
    channel = grpc.aio.insecure_channel(GRPC_LB_TARGET)
    stub = internal_pb2_grpc.TelemetryIngestServiceStub(channel)

    async def _get_worker_counts() -> dict[str, float]:
        async with httpx.AsyncClient(timeout=5.0) as client:
            r = await client.get(f"{PROMETHEUS_URL}/api/v1/query", params={"query": "brim_worker_grpc_batches_total"})
            r.raise_for_status()
            data = r.json()["data"]["result"]
            return {item["metric"]["worker_instance"]: float(item["value"][1]) for item in data}

    try:
        before = await _get_worker_counts()
        accepted_total = 0
        for idx in range(24):
            batch = internal_pb2.UsageBatch(
                events=[
                    internal_pb2.UsageEvent(
                        id=f"chaos-grpc-{uuid.uuid4()}",
                        tenant_id="11111111-1111-1111-1111-111111111111",
                        virtual_key_id="33333333-3333-3333-3333-333333333333",
                        provider="mock",
                        model="mock-gpt-4o",
                        cache_status="MISS",
                        guardrail_action="ALLOWED",
                        prompt_tokens=10,
                        completion_tokens=20,
                        cost_microcents=500,
                        gateway_overhead_ms=3,
                        created_at_unix_ms=int(time.time() * 1000) + idx,
                    )
                ]
            )

            async def _gen(b=batch):
                yield b

            ack = await stub.StreamUsageEvents(
                _gen(),
                metadata=sign_grpc_metadata(INTERNAL_SECRET, method=method),
                timeout=5.0,
            )
            accepted_total += ack.accepted_count

        assert accepted_total == 24
        # Wait one Prometheus scrape interval (5s) for counters to sync
        await asyncio.sleep(6.5)
        after = await _get_worker_counts()
    finally:
        await channel.close()

    delta_w1 = after.get("worker-cron-1", 0.0) - before.get("worker-cron-1", 0.0)
    delta_w2 = after.get("worker-cron-2", 0.0) - before.get("worker-cron-2", 0.0)
    assert delta_w1 > 0 and delta_w2 > 0, f"Expected gRPC h2c distribution across both workers, got w1={delta_w1}, w2={delta_w2}"


def test_chaos_k6_proxy_replica_kill_zero_failed_requests() -> None:
    """Kill proxy-gateway-2 mid-k6-load and verify Traefik evicts cleanly with 0% post-eviction failures."""
    proc = subprocess.Popen(
        [
            "docker",
            "run",
            "--rm",
            "--add-host=host.docker.internal:host-gateway",
            "-v",
            f"{os.getcwd()}/tests/chaos:/scripts:ro",
            "grafana/k6:latest",
            "run",
            "/scripts/k6_failover.js",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        time.sleep(3.5)
        subprocess.run(["docker", "compose", "kill", "proxy-gateway-2"], check=True)
        out, _ = proc.communicate(timeout=45)
        assert proc.returncode == 0, f"k6 failover failed:\n{out}"
    finally:
        subprocess.run(["docker", "compose", "start", "proxy-gateway-2"], check=False)
