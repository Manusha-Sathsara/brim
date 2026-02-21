# Brim Platform — Master Phased Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement one phase at a time. Load **only** the active `phase-<N>-*.md` doc + the specific docs in its **Read Only** header (`GEMINI.md` Rule 1).

**Goal:** Build and verify **Brim**, a multi-tenant AI Spend, Flow & Reliability Gateway, locally via Docker Compose and deployable on \$0 free-tier hybrid cloud.

**Architecture:** 4 bounded services (`api-gateway` Traefik LB, `proxy-gateway` FastAPI hot data plane, `control-plane` FastAPI management/CI/RAG, `worker-cron` Python async rollups/cron) + Next.js Web UI, backed by PostgreSQL 16 + `pgvector 0.8+` (`FORCE RLS`, 16 hash partitions), Valkey/Upstash Redis (Lua budget + loop window + exact cache), and KMS/AES-256-GCM envelope encryption.

**Tech Stack:** Python 3.12, FastAPI (REST/SSE), gRPC (`grpc.aio` + Protobuf v3 internal RPCs), Pydantic v2, `asyncpg`, Alembic, `pgvector`, MongoDB, `fastembed` (`bge-small-en-v1.5`), Redis/Valkey Lua, OpenTelemetry, Prometheus/Grafana/Tempo, Traefik v3 (`h2c` + HTTP), Next.js 15, Playwright, `k6`, Docker Compose, Azure Bicep.

**Spec:** [2025-12-27-brim-system-design.md](../specs/2025-12-27-brim-system-design.md)

## Global Constraints
- Follow `GEMINI.md` strictly: lazy-load docs, tier subagents (`flash`/`flash_lite` for testing & lint, `inherit` for core code & security review), and produce `docs/reports/phase-<N>-report.md` before starting Phase N+1.
- Never log, return on `GET`, or store plaintext `sk-...` keys under `ZERO_CUSTODY`; restrict KEK unwrap strictly to `proxy-gateway`.
- Zero blocking DB/RAG writes on `/v1/chat/completions`; SSE streaming must forward chunks immediately.
- `FORCE ROW LEVEL SECURITY` on all tenant tables (`NULLIF(current_setting('app.current_tenant', true), '')::uuid`).
- Zero idle Redis worker polling; use Postgres `SKIP LOCKED` + `cron_leases`.

## Review Focus (Cross-Phase Failure Modes Pinned by Tests)
1. **Streaming SSE + Budget Reconciliation:** Client disconnects mid-stream -> reserved microcents must still reconcile safely without leaking budget (Phase 2).
2. **Concurrent Burst Overspend:** 20 parallel requests on a key with `\$0.05` remaining -> Redis Lua prevents overspend past the cap (Phase 2).
3. **Cache-Busting / Cross-Tenant Leak:** Tenant A and Tenant B send identical prompts, or identical prompt with different `system_prompt` -> 0% cross-leakage (Phase 3).
4. **Ciphertext / AAD Swap Attack:** Copying Tenant A's `wrapped_dek + ciphertext` into Tenant B's row -> AES-GCM fails `InvalidTag` (Phase 1).
5. **Gateway Down Fail-Open:** Killing all `proxy-gateway` containers while SDK has `fail_open=True` -> app routes directly upstream without crashing (Phase 2 & 5).

## Subagent Orchestration & Intercommunication Protocol
Every task inside Phases 1–5 runs this compact loop to maximize quality while minimizing token spend:
1. **Implementer Subagent (`inherit`, `workspace: inherit`):** Reads *only* the active Phase doc + referenced lines -> writes failing TDD test -> runs test -> implements minimal code -> passes test -> replies with 5-line summary (`files`, `symbols`, `test_cmd`, `output`).
2. **Independent Tester Subagent (`flash`):** Receives *only* file paths + User Flow validation criteria -> writes/runs edge-case & security negative tests -> reports pass/fail.
3. **Independent Reviewer Subagent (`inherit`):** Reviews git diff against `GEMINI.md`, `key-custody-and-zero-trust.md`, and code quality -> outputs `APPROVE` or `FIX_REQUIRED` bullets -> Coordinator fixes before commit.
4. **Phase Gate:** At phase end, Coordinator compiles `docs/reports/phase-<N>-report.md` and gets user sign-off before Phase N+1.

## Phase Roadmap & Realistic Backdated GitHub Schedule (Dec 28, 2025 – Apr 28, 2026)
> Commits use `feat/phase-<N>-<slug>` branches merged via `git merge --no-ff`, `3–6` commits on active days with realistic off-days/breaks.

| Phase | Handoff Doc | Commit Window | Core Outcome & User Flow Validated |
| :--- | :--- | :--- | :--- |
| **Phase 1** | [phase-1-foundation-and-key-vault.md](phase-1-foundation-and-key-vault.md) | Dec 28, 2025 – Jan 24, 2026 | DB + RLS partitions, Auth/RBAC, 3-Mode Key Custody Vault (Flow 1 part 1) |
| **Phase 2** | [phase-2-hot-proxy-budget-and-loop.md](phase-2-hot-proxy-budget-and-loop.md) | Jan 25 – Feb 18, 2026 | OpenAI `/v1` SSE proxy, Redis Lua budget, Loop Breaker, PII, Fail-Open SDK (Flow 1 & 3) |
| **Phase 3** | [phase-3-semantic-cache-and-routing.md](phase-3-semantic-cache-and-routing.md) | Feb 19 – Mar 14, 2026 | 2-tier semantic cache, ONNX embeddings, Circuit Breaker & `mock-llm` failover (Flow 3) |
| **Phase 4** | [phase-4-rag-explainer-cron-and-ci.md](phase-4-rag-explainer-cron-and-ci.md) | Mar 15 – Apr 7, 2026 | gRPC Telemetry Streaming (`proto/brim/v1/internal.proto`), Async Billing, 4 Cron jobs, CI Gate, RAG Explainer (Flow 2 & 4) |
| **Phase 5** | [phase-5-dashboard-chaos-and-cloud.md](phase-5-dashboard-chaos-and-cloud.md) | Apr 8 – Apr 28, 2026 | Dark-slate Next.js Dashboard, Traefik HTTP+`h2c` gRPC LB, Grafana/Chaos tests, Free Cloud IaC (All Flows) |
