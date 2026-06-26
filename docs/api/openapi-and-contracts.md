# Brim — API Contracts, Proxy Protocol & Internal Auth

> **Standards:** OpenAI-compatible `/v1/*` proxy surface + REST/JSON management `/api/v1/*` + **RFC 9457** (`application/problem+json`) error responses + `Idempotency-Key` on mutating `POST`s.

---

## 1. Proxy Data Plane (`proxy-gateway` via `api-gateway /v1/*`)

### `POST /v1/chat/completions` & `POST /v1/embeddings`
- **Auth:** `Authorization: Bearer brm_vk_<virtual_key>` (or `X-Brim-Policy-Key` + `X-Upstream-Authorization`, OR composite `Authorization: Bearer brm_zc_<policy_id>:<upstream_sk>` for strict 2-line SDK use in `ZERO_CUSTODY` mode).
- **Optional Brim Governance Headers:**
  - `X-Brim-Session-Id`: Enables sliding-window loop detection per agent/user thread (falls back to `(virtual_key_id, sha256(system_prompt + client_ip))` if omitted).
  - `X-Brim-Run-Id`: Tags CI/CD or batch simulation runs.
  - `X-Brim-Cache`: `auto` (default) | `bypass` | `force`.
  - `X-Brim-Route-Hint`: `auto` | `economy` | `flagship`.
- **Stream & Disconnect Handling (`stream=true`):**
  - `proxy-gateway` injects `stream_options: {"include_usage": true}` for OpenAI-compatible streams, forwards SSE `data: {...}\n\n` chunks immediately, counts tokens locally (`tiktoken`) as fallback if the client aborts mid-stream before `[DONE]`, and reconciles Redis microcents cleanly.
  - On `stream=true` **cache hit**, `proxy-gateway` synthetically streams the cached `response_payload` as standard SSE chunks (`[DONE]` terminated).
- **Response Headers Added by Brim:**
  - `X-Brim-Cache-Status`: `HIT_EXACT` | `HIT_SEMANTIC` | `MISS`
  - `X-Brim-Provider-Used`: e.g., `groq/llama-3.3-70b-versatile`
  - `X-Brim-Cost-Microcents`: exact computed request cost (`0` on cache hit; `1 USD = 100_000_000 microcents`)
  - `X-Brim-Budget-Remaining-Microcents`: `min(daily_remaining, monthly_remaining)`
- **Prevention Rejections (RFC 9457 `429`):**
  - `code: "BUDGET_EXCEEDED"` (daily/monthly cap reached before upstream call)
  - `code: "LOOP_DETECTED"` (sliding-window repetition threshold tripped)
  - `code: "RATE_LIMIT_EXCEEDED"` (RPM/TPM limit tripped)

---

## 2. Control Plane API (`control-plane` via `api-gateway /api/v1/*`)

### 2.1 Health, Tenants & Auth
- `GET /health/live` -> `200 {"status":"alive"}`
- `GET /health/ready` -> `200` (checks Postgres + Redis + KMS reachability) or `503`
- `POST /dev/token` *(Enabled strictly when `APP_ENV=local` and `DEV_AUTH_ENABLED=true`)* -> Issues signed RS256 dev JWTs; cloud uses Clerk/Auth0 Free OIDC JWKS.
- `POST /api/v1/tenants` -> Creates workspace (`custody_mode`: `ZERO_CUSTODY` | `ENVELOPE_VAULT` | `BYOC_SELF_HOSTED`) and binds creator as `OWNER`.
- RBAC Roles: `OWNER`, `ADMIN`, `FINOPS`, `DEVELOPER`, `AUDITOR`.

### 2.2 Vault, Virtual Keys & BYOC (`Idempotency-Key` required on `POST`)
- `POST /api/v1/vault/keys` / `GET /api/v1/vault/keys` / `DELETE /api/v1/vault/keys/{id}` — Stores/lists/rotates masked upstream provider keys in `ENVELOPE_VAULT` (**raw key is never returned**). Rejects custom base URLs pointing to RFC 1918 / IMDS (`422 SSRF_FORBIDDEN`).
- `POST /api/v1/virtual-keys` / `GET /api/v1/virtual-keys` / `PATCH /api/v1/virtual-keys/{id}` — Creates/updates `brm_vk_...` with `routing_policy`, `daily_cap_microcents`, `monthly_cap_microcents`, `rpm_limit`, `tpm_limit`, `loop_max_repeats`, `semantic_cache_enabled`, `cache_ttl_seconds`, `fail_open_recommended`.
- `POST /api/v1/virtual-keys/{id}/revoke` — Marks revoked in Postgres AND writes `brm:revoked:{vk_hash}` in Redis (read atomically inside `reserve_budget_lua` and evicted from `proxy-gateway` 15s RAM cache).
- `GET /api/v1/byoc/policy` & `POST /api/v1/byoc/usage` — Policy snapshot pull & anonymized telemetry push for `BYOC_SELF_HOSTED` customer-VPC proxies.

### 2.3 CI/CD Pre-Merge Gate & RAG Root-Cause Explainer
- `POST /api/v1/ci/simulate`
  - Input: `{ "virtual_key_id": "uuid", "baseline_run_id": "main-latest", "candidate_traces": [...] }`
  - Evaluates token growth %, projected monthly cost delta, and loop patterns; returns `status: "PASS" | "FAIL"` + markdown PR comment summary.
- `POST /api/v1/rag/docs` — Uploads architecture/PR/runbook Markdown or JSON deploy events to be indexed for cost-spike investigation.
- `POST /api/v1/rag/investigate`
  - Uses dedicated **Brim System LLM config** (`BRIM_SYSTEM_LLM_PROVIDER` -> Ollama/Groq/Gemini, completely isolated from tenant `vault_keys`).
  - Input: `{ "question": "Why did coding-agent spend spike at 03:14 UTC?", "time_window_hours": 24 }`
  - Output: Grounded explanation citing exact `usage_event_id`s, `anomaly_id`s, and `rag_doc_chunk_id`s—or `status: "INSUFFICIENT_TELEMETRY"` if logs don't support a claim.

### 2.4 Audit, Usage & Internal Service Endpoints
- `GET /api/v1/usage/events?virtual_key_id=...&limit=50` & `GET /api/v1/usage/summary?group_by=virtual_key|model|day`
- `GET /api/v1/audit-logs?cursor=...` — Returns per-tenant hash-chained audit records (`tenant_seq`, `prev_hash`, `entry_hash`).
- `POST /internal/v1/worker/wakeup` & `POST /internal/v1/cron/tick` — Internal HTTP webhook bridge (for external Cron/ACA Scheduled Jobs); verified via `X-Service-Signature: t=<unix>,n=<uuid>,sig=<hmac_sha256(secret, t + "." + n + "." + body)>` (`<=60s` skew, nonce checked in Redis).

---

## 3. Internal gRPC Contracts (`proto/brim/v1/internal.proto`)

All high-volume internal service-to-service communication uses **gRPC over HTTP/2 (`h2c` behind Traefik / ACA Envoy `transport: http2` L7 LB)** with Protobuf v3 binary framing, strict RPC deadlines (`2s`–`5s`), and an HMAC-SHA256 `grpc.aio.ServerInterceptor` validating `x-service-signature` metadata (`t=<unix>,n=<nonce>,sig=<hex>`, `<=60s` skew + Redis nonce check).

```protobuf
syntax = "proto3";
package brim.v1;

service TelemetryIngestService {
  // Persistent client-stream from proxy-gateway / BYOC proxies to worker-cron
  rpc StreamUsageEvents (stream UsageBatch) returns (IngestAck);
}

service WorkerControlService {
  rpc Wakeup (WakeupRequest) returns (Ack);
  rpc CronTick (CronTickRequest) returns (CronTickResponse);
}

message UsageEvent {
  string id = 1;
  string tenant_id = 2;
  string virtual_key_id = 3;
  string provider = 4;
  string model = 5;
  string cache_status = 6;
  string guardrail_action = 7;
  int32 prompt_tokens = 8;
  int32 completion_tokens = 9;
  int64 cost_microcents = 10;
  int64 saved_microcents = 11;
  int32 gateway_overhead_ms = 12;
  int64 created_at_unix_ms = 13;
}

message UsageBatch { repeated UsageEvent events = 1; }
message IngestAck { int32 accepted_count = 1; int32 deduplicated_count = 2; }
message WakeupRequest { string source = 1; string request_id = 2; }
message Ack { bool ok = 1; }
message CronTickRequest { string job_name = 1; bool force = 2; }
message CronTickResponse { bool executed = 1; int64 fencing_token = 2; }
```


---

## 4. Phase 6–8 Auth, Tenant Consent & Full CRUD Endpoints

### 4.1 User Auth, Sessions & Profile (`/api/v1/auth/*`, proxied via `/api/brim/*`)
- `POST /api/v1/auth/register` — Creates user + initial workspace; enforces strong password (`>= 8` chars, `>= 2` character classes, no whitespace/common passwords) and rate limits per IP. Does **not** silently claim pending invites.
- `POST /api/v1/auth/login` — Rate-limited login issuing RS256 `brim_session` cookie (Next.js BFF strips `"access_token"` from browser JSON).
- `GET /api/v1/auth/me` / `PATCH /api/v1/auth/me` — Returns profile + companies + RBAC role; changing `email` requires `current_password` and never auto-claims workspace invites.
- `POST /api/v1/auth/change-password` — Validates `current_password` + new strong password and stamps microsecond `user_revocations` across Redis & Postgres.
- `POST /api/v1/auth/switch-company` — Issues fresh tenant-scoped RS256 JWT cookie (`member` verified).
- `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/logout-all` — Sliding token refresh and Redis+Postgres `jti`/`urev` session invalidation.
- `POST /dev/token` — Blocked at Traefik edge (`404`) and Next.js BFF (`403`); raises startup `RuntimeError` if enabled in `APP_ENV=production`.

### 4.2 Workspaces & Consent-Based Team Invites (`/api/v1/tenants/*`)
- `POST /api/v1/tenants` / `PATCH /api/v1/tenants/current` / `DELETE /api/v1/tenants/current` — Workspace creation, rename/custody updates, and deletion.
- `GET /api/v1/tenants/members`, `PATCH /api/v1/tenants/members/{id}`, `DELETE /api/v1/tenants/members/{id}` — RBAC role management (`OWNER` protection & `409 LAST_OWNER`).
- `POST /api/v1/tenants/members` — Creates pending `INVITED` entry without disclosing existing accounts or forcing membership.
- `GET /api/v1/tenants/my-invites` & `POST /api/v1/tenants/invites/accept` — Lets the signed-in recipient inspect and explicitly accept workspace invitations.

### 4.3 Extended Vault & Virtual Key CRUD (`/api/v1/vault/*`, `/api/v1/virtual-keys/*`)
- `PATCH /api/v1/vault/keys/{id}` — Requires `REKEY_REQUIRED` (`api_key` re-submission) whenever `custom_base_url` is changed; validates SSRF & ownership.
- `DELETE /api/v1/vault/keys/{id}` — Safely removes unused upstream keys (`409` if referenced by active routing policy).
- `POST /api/v1/virtual-keys/{id}/rotate` & `DELETE /api/v1/virtual-keys/{id}` — Rotates secret prefix/hash cleanly (`24h` grace or immediate replacement) and permanently deletes revoked keys. `FINOPS` edits on `PATCH /api/v1/virtual-keys/{id}` are constrained to spending caps and `is_revoked=True`.
