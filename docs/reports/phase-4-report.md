# Phase 4 Completion Report — gRPC Streaming, MongoDB Telemetry, Cron, CI Gate & RAG Explainer

- **Date / Commit Window:** `2026-03-15` .. `2026-04-07` (natural off-days between `Mar 16`, `Mar 19`, `Mar 24`, `Mar 29`, `Apr 3`, `Apr 7`)
- **Phase Plan:** [phase-4-rag-explainer-cron-and-ci.md](../superpowers/plans/phase-4-rag-explainer-cron-and-ci.md)
- **Branch Merged:** `feat/phase-4-rag-cron-ci` -> `main` (`git merge --no-ff`)
- **Reviewer / Tester Subagents:** `Phase 4 Independent Tester` (`flash`), `Phase 4 Independent Reviewer` (`inherit`)

## 1. Planned vs. Completed
| Task | Planned Deliverable | Actual Status | Notes / Variance |
| :--- | :--- | :--- | :--- |
| Task 4.1 | `proto/brim/v1/internal.proto`, gRPC `StreamUsageEvents` + `Wakeup`, HMAC interceptor, MongoDB `usage_events` + rollups, BYOC routes | **Done** | Added tenant-scoped Mongo `_id`, pre-aggregated hourly rollups, `group_by` aggregation |
| Task 4.2 | Atomic Postgres `cron_leases` scheduler + 4 distributed cron jobs | **Done** | Added Alembic migration `003_prune_cache_fn` (`SECURITY DEFINER`) for `FORCE RLS` cleanup |
| Task 4.3 | CI/CD PR Cost Gate (`/api/v1/ci/simulate`) + hybrid RAG root-cause explainer + deterministic citation verifier | **Done** | Added `time_window_hours` SQL filter, XML prompt isolation, min-12-char quote guard |

## 2. What Went Well
- Full Polyglot Persistence verified live: PostgreSQL 16 (`pgvector` + `FORCE RLS` + `cron_leases` + `outbox_events`), MongoDB 8 (`usage_events` TTL + `usage_rollups_hourly`), Valkey 8, and gRPC HTTP/2 streaming all passed in 6.01s.
- Independent reviewer (`inherit`) uncovered major subtle bugs (hanging `stream_unary` `_DenyHandler`, `FORCE RLS` blocking global cache pruning, cross-tenant Mongo `_id` collision, and 1-char citation quote bypass) before Phase 5.

## 3. What Went Wrong
- **`pymongo` `AsyncMongoClient` Event Loop Binding:** Using Starlette's sync `TestClient` against routes backed by `AsyncMongoClient` raised a cross-loop `RuntimeError`; switched integration test client to `httpx.AsyncClient`.
- **Unhandled Outbox Silent `DONE`:** `Wakeup` initially passed `handlers=None` and marked unknown event types `DONE` instead of failing to `DEAD_LETTER`.

## 4. Missed Items & Late Discoveries (Fixed in Review Loop)
1. **gRPC `_DenyHandler` Streaming Mismatch & Nonce Binding:** Fixed `_make_deny_handler` to preserve `(request_streaming, response_streaming)` flags, bound RPC method path into HMAC, and wired Redis `SET NX` nonce check.
2. **`UsageSink` Flush Data Loss & Channel Churn:** Fixed `deque(maxlen=10_000)` to pop only after `IngestAck` succeeds and reuse a persistent gRPC channel.
3. **`FORCE RLS` Blocking `semantic-cache-ttl-prune`:** Added migration `003_prune_cache_fn` (`SECURITY DEFINER`) so `brim_app` can prune expired cache rows across tenants safely.
4. **MongoDB Cross-Tenant `_id` & Rollup Race:** Scoped `_id` as `f"{tenant_id}:{event.id}"`, pre-aggregated hourly increments before `bulk_write`, and implemented `GET /api/v1/usage/summary?group_by=...`.
5. **RAG Citation 1-Char Bypass & `time_window_hours`:** Enforced minimum 12-char quote check, short-circuited empty retrieval before calling LLM, applied `make_interval(hours => :hrs)`, and wrapped prompt/chunks in XML tags.

## 5. Test & Verification Results
| Suite | Command | Result | Scope / Caveats |
| :--- | :--- | :--- | :--- |
| Migrations | `alembic upgrade head` | **PASS** (`002_partitions_rls -> 003_prune_cache_fn`) | Verified against live `pgvector:pg16` |
| Full Suite (Phase 1–4) | `d:\dev\brim\.venv\Scripts\pytest.exe d:\dev\brim\tests -v` | **24 passed, 0 failed, 0 skipped** (6.01s) | Live Postgres 16, Valkey 8, MongoDB 8, gRPC HTTP/2, ONNX `bge-small` |

## 6. Improvements & Obstacles
- **Improvement for Phase 5:** Wire live `docker-compose.yml` with `2x proxy-gateway`, `control-plane`, `worker-cron`, Traefik LB (REST `:80` + gRPC `h2c` `:9091`), Next.js Brim Brand Dashboard, Prometheus/Grafana/Tempo, `k6` failover chaos tests, and Azure Container Apps Bicep IaC!

## 7. What's Ahead (Phase 5 Readiness)
- **Entry Criteria Met:** Yes — all 4 backend subsystems are verified end-to-end with 24/24 passing tests.
- **Next Phase:** [phase-5-dashboard-chaos-and-cloud.md](../superpowers/plans/phase-5-dashboard-chaos-and-cloud.md) (Final UI, full Compose + Traefik LB, Chaos suite, and Free Hybrid Cloud IaC).
