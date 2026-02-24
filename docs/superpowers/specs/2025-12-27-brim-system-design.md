# Brim — Master System Design Specification

> **Date:** 2025-12-27  
> **Tagline:** *Never spill past your limit.*  
> **Scope:** Full local-first architecture (`docker compose up`) + \$0 free-tier hybrid cloud deployment (`Azure Container Apps` + `Cloudflare` + `Neon` + `Upstash` + `Grafana Cloud`) + investor-scale Azure VNet upgrade path.

---

## 1. Goals, Non-Goals & Anti-Goals

### 1.1 Goals
1. **Drop-In Integration:** 2-line OpenAI SDK `base_url` + `api_key` swap supporting both standard JSON and SSE token streaming (`stream=True`).
2. **Planning > Prevention > Detection:**
   - *Planning:* CI/CD PR cost & loop dry-run gate (`POST /api/v1/ci/simulate`) before code merges.
   - *Prevention:* `<15 ms` hot-path atomic budget reservation, sliding-window loop breaker, cache-safe PII pseudonymization, semantic caching, and complexity-based model routing.
   - *Detection:* Async billing attribution, cron price-table syncs, anomaly alerts, and a **citation-backed RAG Root-Cause Explainer**.
3. **Unquestionable Key Custody:** 3 selectable modes (`ZERO_CUSTODY` pass-through, `ENVELOPE_VAULT` KMS-wrapped DEK, `BYOC_SELF_HOSTED` customer-VPC proxy).
4. **Zero-Downtime Resilience:** Multi-replica Traefik/Envoy load balancing, per-provider circuit breakers + automatic fallback, and client-side **Fail-Open** fallback option.

### 1.2 Non-Goals (v1)
- Fine-tuning or hosting custom GPU weights (Brim routes/governs inference; it is not a GPU training cloud).
- Modifying consumer ChatGPT Plus / Claude.ai web seat accounts (API/SDK workloads only).

### 1.3 Anti-Goals
- **Never Block Hot Inference on Analytics:** Postgres billing inserts, RAG indexing, or OTel flushes must never sit synchronously in the user's LLM response path.
- **Never Break Streaming:** Never buffer full SSE streams before forwarding the first token to end users.
- **Never Leak Keys:** `control-plane` must never possess KMS DEK-unwrapping privileges or return raw `sk-...` keys after initial write.

---

## 2. System Architecture (C4 Container View)

```mermaid
flowchart TB
    App["Customer App / CI Pipeline / Browser"]
    LB["Load Balancer & Edge (Traefik Local / Cloudflare + ACA Envoy)"]

    subgraph Compute["4 Bounded Services"]
        Web["Brim Dashboard (Next.js)"]
        PGW["proxy-gateway (FastAPI Async Hot Path: Budget, Loop, Cache, Router, SSE Tee)"]
        CP["control-plane (FastAPI REST + Internal gRPC Client: Auth, Vault, CI, RAG)"]
        WC["worker-cron (Python Async + gRPC Server: Usage Stream, Rollups, RAG, Cron)"]
    end

    subgraph Data["State & Telemetry"]
        PG["PostgreSQL 16 + pgvector 0.8+ (FORCE RLS, Partitions, Outbox, Audit Chain)"]
        Redis["Valkey / Upstash Redis (Lua Budget Reserve, Loop Window, Fast Cache)"]
        KMS["KMS / Local Master KEK (Unwrap Strictly Restricted to proxy-gateway)"]
        OTel["Prometheus + Grafana + Tempo"]
    end

    Upstream["Upstream AI Providers (Mock LLM / Ollama / Groq / Gemini / OpenAI / Anthropic)"]

    App -->|"/v1/* (Hot Inference)"| LB
    App -->|"/api/v1/* & UI"| LB
    LB -->|"Least-Conn + Health Probes"| PGW
    LB --> CP
    LB --> Web
    PGW -->|"Atomic Lua Budget + Loop + Exact Cache (<5 ms)"| Redis
    PGW -->|"Unwrap DEK in RAM Only"| KMS
    PGW -->|"Tenant-Partitioned Semantic Cache (ONNX bge-small)"| PG
    PGW -->|"Circuit-Broken Stream / Fallback"| Upstream
    PGW -.->|"gRPC Client-Stream (Protobuf Telemetry) via Traefik h2c LB"| WC
    PGW -.->|"Async Buffered Outbox / Non-Blocking Event"| PG
    CP -->|"ACID Policies, Vault Wrap, RAG Query"| PG
    CP -->|"gRPC Unary (Wakeup / CronTick / HMAC Metadata)"| WC
    CP -->|"Key Revocation PubSub"| Redis
    WC -->|"SKIP LOCKED Rollups, Price Sync, RAG Chunking"| PG
    PGW -.->|"OTLP"| OTel
    CP -.->|"OTLP"| OTel
    WC -.->|"OTLP"| OTel
```

---

## 3. Bounded Service Responsibilities

1. **`api-gateway` (Traefik v3 / Cloudflare + ACA Envoy):**
   - Routes `/v1/*` exclusively to `proxy-gateway` replicas (least-conn LB, `/health/ready` eviction).
   - Routes `/api/v1/*` to `control-plane` and `/` to `web`; blocks `/internal/v1/*` and internal gRPC ports from public internet.
   - Provides **L7 HTTP/2 (`h2c`) gRPC load balancing** across internal `worker-cron` / `control-plane` replicas so persistent HTTP/2 channels do not pin to a single pod.
   - Enforces edge payload caps (10 MB), strips spoofed `X-Internal-*` and `X-Tenant-*` headers (preserving `X-Upstream-Authorization` for `ZERO_CUSTODY`), injects `X-Request-Id`.
2. **`proxy-gateway` (Hot-Path Data Plane — `<15 ms` Target Overhead):**
   - Resolves Virtual Key (`brm_vk_...` via `resolve_virtual_key_by_hash` cached 15s in RAM) OR `ZERO_CUSTODY` pass-through (`X-Upstream-Authorization` or `brm_zc_<policy>:<sk>`).
   - **Redis Atomic Lua Pre-Reserve:** Atomically checks revocation + dual daily/monthly microcent caps (`1 USD = 1e8 microcents`) using `min(model_max_output, 4096)` fallback estimation, hydrating from Postgres on cold Redis miss via `SETNX` lock, and reconciles exact `prompt_tokens + completion_tokens` (with `stream_options.include_usage` + `tiktoken` disconnect fallback).
   - **Loop Detector:** Sliding-window structural + semantic hash check per `(virtual_key_id, session_id)` (falling back to `(virtual_key_id, sha256(system_prompt + client_ip))` when `X-Brim-Session-Id` is omitted), running **before** cache lookup so runaway loops cannot spin silently (`429 LOOP_DETECTED`).
   - **Cache-Safe PII Scrubber:** Deterministic per-tenant daily HMAC placeholders (`[EMAIL_a4c1]`) with in-request RAM reverse-map re-hydration.
   - **Two-Tier Semantic Cache:** Tier 1 exact SHA-256 hash in Redis (`<2 ms`); Tier 2 `bge-small-en-v1.5` (quantized ONNX CPU, ~8 ms) cosine lookup in tenant-partitioned `pgvector` (`>= 0.92`, scoped by `(tenant_id, virtual_key_id, model, system_prompt_sha256, temperature, top_p, tools_sha256, response_format_sha256, is_single_turn)`), synthetically streaming cached answers as SSE when `stream=true`.
   - **Complexity Router & Circuit-Broken Upstream Pool:** Routes per `routing_policy` (`primary`, `economy`, `fallbacks`); runs per-provider circuit breakers (`CLOSED -> OPEN -> HALF_OPEN` on 3 failures/timeouts) with automatic fallback; tees SSE chunks directly to client.
   - **Async Usage Sink:** Buffers deterministic-UUID `usage_events` (`ON CONFLICT DO NOTHING`) in memory and flushes batches every 250 ms (or on `SIGTERM`) via persistent **gRPC client-streaming (`TelemetryIngestService.StreamUsageEvents`)** (with direct Postgres outbox fallback) without delaying the client stream.
3. **`control-plane` (Management, CI Gate & RAG Explainer):**
   - OIDC JWT + RBAC (`OWNER`, `ADMIN`, `FINOPS`, `DEVELOPER`, `AUDITOR`), Virtual Key issuance, Vault KEK wrapping (write-only—cannot unwrap).
   - **CI/CD Simulator (`POST /api/v1/ci/simulate`):** Replays/evaluates prompt traces in dry-run mode against baseline commit stats to block wasteful PRs before merge.
   - **Citation-Backed RAG Cost Explainer:** Uses dedicated `BRIM_SYSTEM_LLM` config (isolated from tenant `vault_keys`) to answer engineering questions (*"Why did spend spike?"*) via hybrid search (dense + Postgres `tsvector` + RRF) over indexed billing anomaly summaries, architecture docs, and GitHub deploy notes—enforcing deterministic citation checks (`anomaly_id` / `rag_doc_chunk_id`) so zero fabricated root causes appear.
4. **`worker-cron` (Async Rollups, gRPC Telemetry Server, RAG Indexer & Cron):**
   - Exposes internal **`grpc.aio` server (`:9091`, HTTP/2 `h2c` behind Traefik/ACA Envoy)** with HMAC interceptor (`x-service-signature`) handling `TelemetryIngestService.StreamUsageEvents` and `WorkerControlService` (`Wakeup`, `CronTick`).
   - Consumes `outbox_events` (`claim_outbox_batch` `SECURITY DEFINER` `SKIP LOCKED` + `LISTEN/NOTIFY` locally / gRPC `Wakeup` on cloud) to materialize hourly cost rollups, fire Slack/webhook budget alerts (80%/100%), and chunk/embed uploaded architecture docs & deploy notes.
   - **4 Lease-Locked Distributed Cron Jobs (`cron_leases`):**
     1. `pricing-catalog-sync` (Daily): Syncs model input/output per-1M-token pricing tables (`*_microcents_per_1m`) with versioned effective timestamps.
     2. `budget-window-reconciler` (Every 5 min): Reconciles Redis real-time microcent counters with durable Postgres `usage_events` over closed intervals `>60s` old and resets expired daily/monthly windows.
     3. `semantic-cache-ttl-prune` (Hourly): Purges expired semantic cache vectors so stale answers never linger.
     4. `anomaly-digest-and-audit` (Hourly/Daily): Detects >2x Z-score spend anomalies, indexes daily anomaly narratives for the RAG explainer, and computes per-tenant audit chain checkpoints.

---

## 4. Observability & SLO Targets

| Domain | Metric (SLI) | Target SLO |
| :--- | :--- | :--- |
| **`proxy-gateway` Overhead** | P95 added latency (excluding upstream LLM time) | `< 15 ms` (cache miss) / `< 25 ms` (cache hit) |
| **Proxy Availability** | Non-5xx gateway error rate under single-replica kill | `99.95%` (`0` dropped requests during Traefik failover) |
| **Loop Detection Speed** | Detection + block enforcement latency | `< 5 ms` |
| **Cost Attribution Accuracy** | Variance between Redis reserved spend & Postgres reconciled ledger | `< 0.1%` (reconciled every 5 min) |
| **RAG Cost Explainer** | Citation coverage on retrieved telemetry/PR chunks | `100%` verified IDs (or `INSUFFICIENT_TELEMETRY`) |
