# Phase 4 Handoff: Async Billing (`SKIP LOCKED`), Lease Cron, CI PR Gate & RAG Cost Explainer

- **Read Only:** `GEMINI.md`, `docs/adr/ADR-004-postgres-outbox-and-async-billing.md`, `docs/api/openapi-and-contracts.md` (Section 2.3), `docs/data/database-schema-and-migrations.md`
- **Commit Window:** Mar 15 – Apr 7, 2026 (3–6 atomic commits/day)
- **User Flows Validated:** Flow 2 (CI/CD PR Cost Gate blocks wasteful PR), Flow 4 (3 AM anomaly alert + citation-verified RAG explanation).

## Tasks
### Task 4.1: Protobuf Internal gRPC (`TelemetryIngestService` + `WorkerControlService`) & Async Billing Rollups
- **Files:** `proto/brim/v1/internal.proto`, `services/shared/brim_shared/grpc_auth.py`, `services/proxy-gateway/brim_proxy/telemetry/usage_sink.py`, `services/control-plane/app/routes/{usage.py,byoc.py}`, `services/worker-cron/app/{grpc_server.py,consumer.py,rollups.py}`, `tests/integration/test_async_billing_rollups.py`
- **Steps:** Compile `.proto` via `grpcio-tools`; TDD tests verifying `TelemetryIngestService.StreamUsageEvents` client-streaming (with `x-service-signature` gRPC metadata interceptor, `ON CONFLICT (id) DO NOTHING`, buffered 250ms + clean `SIGTERM` flush), `WorkerControlService.Wakeup`, `claim_outbox_batch` `SKIP LOCKED`, `POST /api/v1/byoc/usage` + `GET /api/v1/usage/events`, and `<0.1%` variance against Redis microcent counters -> implement -> commit.

### Task 4.2: 4 Lease-Locked Distributed Cron Jobs (`cron_leases` + Deterministic UUIDv5)
- **Files:** `services/worker-cron/app/cron/{scheduler.py,jobs.py}`, `tests/integration/test_cron_leases.py`
- **Jobs:** `pricing-catalog-sync`, `budget-window-reconciler`, `semantic-cache-ttl-prune`, `anomaly-digest-and-audit` (indexes anomaly summaries for RAG + writes per-tenant audit checkpoint).
- **Steps:** TDD concurrency test with 2 simultaneous `worker-cron` schedulers proving single-winner fencing token execution -> implement -> commit.

### Task 4.3: CI/CD Pre-Merge Cost Simulator & Citation-Verified RAG Root-Cause Explainer
- **Files:** `services/control-plane/app/routes/{ci_simulate.py,rag_explainer.py}`, `services/control-plane/app/rag/{retriever.py,citation_verifier.py}`, `tests/integration/test_ci_and_rag_explainer.py`
- **Steps:** TDD tests for PR `+300%` token bloat returning `FAIL`, and RAG explainer citing exact `anomaly_id` / `rag_doc_chunk_id` (downgrading fabricated IDs to `INSUFFICIENT_TELEMETRY`) -> implement -> commit.

## Phase 4 Subagent & Review Gate
1. **Independent Tester (`flash`):** Run async billing, split-brain cron, CI gate, and RAG citation verification suites.
2. **Independent Reviewer (`inherit`):** Verify zero idle Redis polling (`worker-cron` talks only to Postgres) and strict RAG citation verification.
3. **Output:** Create `docs/reports/phase-4-report.md` before starting Phase 5.
