# Brim — PostgreSQL 16 + `pgvector` Schema, Partitioning & RLS

> **Core Invariants:** Strict `FORCE ROW LEVEL SECURITY` on all tenant tables (fail-closed `NULLIF(current_setting('app.current_tenant', true), '')::uuid`), 16-way `HASH(tenant_id)` partitioning on `semantic_cache_entries` and `rag_doc_chunks`, atomic Outbox + Cron Leases, and per-tenant hash-chained `audit_logs`.

---

## 1. Key Tables & DDL

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,48}$'),
    name TEXT NOT NULL,
    custody_mode TEXT NOT NULL DEFAULT 'ENVELOPE_VAULT'
        CHECK (custody_mode IN ('ZERO_CUSTODY', 'ENVELOPE_VAULT', 'BYOC_SELF_HOSTED')),
    payload_retention_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    oidc_issuer TEXT NOT NULL,
    oidc_subject TEXT NOT NULL,
    email TEXT NOT NULL,
    UNIQUE (oidc_issuer, oidc_subject)
);

CREATE TABLE tenant_memberships (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'FINOPS', 'DEVELOPER', 'AUDITOR')),
    PRIMARY KEY (tenant_id, user_id)
);

-- Envelope-encrypted upstream provider keys (only proxy-gateway holds KEK unwrap permission)
CREATE TABLE vault_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('openai', 'anthropic', 'gemini', 'groq', 'azure_openai', 'ollama', 'mock')),
    label TEXT NOT NULL,
    masked_preview TEXT NOT NULL,
    kms_key_id TEXT NOT NULL DEFAULT 'local-rsa-v1',
    wrapped_dek BYTEA NOT NULL,
    ciphertext BYTEA NOT NULL,
    nonce BYTEA NOT NULL,
    key_version INT NOT NULL DEFAULT 1,
    custom_base_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE virtual_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_sha256 CHAR(64) UNIQUE NOT NULL,
    daily_cap_microcents BIGINT NOT NULL CHECK (daily_cap_microcents >= 0),
    monthly_cap_microcents BIGINT NOT NULL CHECK (monthly_cap_microcents >= 0),
    rpm_limit INT NOT NULL DEFAULT 600,
    tpm_limit INT NOT NULL DEFAULT 250000,
    loop_max_repeats INT NOT NULL DEFAULT 6,
    loop_window_seconds INT NOT NULL DEFAULT 20,
    semantic_cache_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    cache_similarity_threshold REAL NOT NULL DEFAULT 0.92,
    cache_ttl_seconds INT NOT NULL DEFAULT 86400,
    fail_open_recommended BOOLEAN NOT NULL DEFAULT TRUE,
    -- Explicit multi-provider routing + fallback credentials schema:
    -- {"mode":"balanced","primary":{"vault_key_id":"uuid","model":"gpt-4o-mini"},
    --  "economy":{"vault_key_id":"uuid","model":"llama-3.1-8b-instant"},
    --  "fallbacks":[{"vault_key_id":"uuid","model":"gemini-2.0-flash","trigger_on":["429","5xx","timeout"]}]}
    routing_policy JSONB NOT NULL,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 1.1 Partitioned Vector Tables (`semantic_cache_entries` & `rag_doc_chunks`)
```sql
CREATE TABLE semantic_cache_entries (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    virtual_key_id UUID NOT NULL,
    model TEXT NOT NULL,
    system_prompt_sha256 CHAR(64) NOT NULL,
    temperature REAL NOT NULL,
    top_p REAL NOT NULL DEFAULT 1.0,
    tools_sha256 CHAR(64) NOT NULL,
    response_format_sha256 CHAR(64) NOT NULL,
    is_single_turn BOOLEAN NOT NULL DEFAULT TRUE,
    prompt_exact_sha256 CHAR(64) NOT NULL,
    embedding vector(384) NOT NULL,
    response_payload JSONB NOT NULL,
    tokens_saved INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id)
) PARTITION BY HASH (tenant_id);

CREATE TABLE rag_doc_chunks (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('ARCH_DOC', 'PR_DEPLOY', 'ANOMALY_SUMMARY')),
    source_ref TEXT NOT NULL,
    content TEXT NOT NULL,
    embedding vector(384) NOT NULL,
    tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', source_ref || ' ' || content)) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id)
) PARTITION BY HASH (tenant_id);
-- Migrations create 16 hash partitions (p00..p15) with local HNSW + GIN indexes.
-- Adaptive query planner: exact cosine scan if tenant rows < 2,000; hnsw.iterative_scan='relaxed_order' above 2,000.
```

### 1.2 Usage Events, Model Pricing, Outbox, Cron Leases & Per-Tenant Audit Chain
```sql
-- Exact currency unit: 1 USD = 100,000,000 microcents (1e8)
CREATE TABLE model_pricing (
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    input_microcents_per_1m BIGINT NOT NULL,
    output_microcents_per_1m BIGINT NOT NULL,
    effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (provider, model, effective_from)
);

CREATE TABLE usage_events (
    id UUID PRIMARY KEY, -- Deterministic/pre-generated UUID for ON CONFLICT DO NOTHING flush idempotency
    tenant_id UUID NOT NULL,
    virtual_key_id UUID NOT NULL,
    run_id TEXT,
    session_id TEXT,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    cache_status TEXT NOT NULL CHECK (cache_status IN ('HIT_EXACT', 'HIT_SEMANTIC', 'MISS')),
    guardrail_action TEXT NOT NULL DEFAULT 'ALLOWED' CHECK (guardrail_action IN ('ALLOWED', 'BLOCKED_BUDGET', 'BLOCKED_LOOP', 'FALLBACK_USED')),
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    cost_microcents BIGINT NOT NULL DEFAULT 0,
    saved_microcents BIGINT NOT NULL DEFAULT 0,
    gateway_overhead_ms INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE usage_rollups_hourly (
    tenant_id UUID NOT NULL,
    virtual_key_id UUID NOT NULL,
    hour_bucket TIMESTAMPTZ NOT NULL,
    model TEXT NOT NULL,
    request_count BIGINT NOT NULL DEFAULT 0,
    cache_hit_count BIGINT NOT NULL DEFAULT 0,
    blocked_count BIGINT NOT NULL DEFAULT 0,
    total_cost_microcents BIGINT NOT NULL DEFAULT 0,
    total_saved_microcents BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, virtual_key_id, hour_bucket, model)
);

CREATE TABLE anomalies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    virtual_key_id UUID NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    baseline_microcents BIGINT NOT NULL,
    observed_microcents BIGINT NOT NULL,
    z_score REAL NOT NULL,
    summary TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE alert_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK (channel IN ('SLACK_WEBHOOK', 'GENERIC_WEBHOOK', 'EMAIL')),
    target_url TEXT NOT NULL,
    threshold_pct INT NOT NULL DEFAULT 80 CHECK (threshold_pct IN (80, 100)),
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE idempotency_keys (
    tenant_id UUID NOT NULL,
    idem_key TEXT NOT NULL,
    request_sha256 CHAR(64) NOT NULL,
    response_status INT NOT NULL,
    response_body JSONB NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (tenant_id, idem_key)
);

CREATE TABLE outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'DONE', 'DEAD_LETTER')),
    attempts INT NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_until TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cron_leases (
    job_name TEXT PRIMARY KEY,
    holder_id TEXT NOT NULL,
    fencing_token BIGINT NOT NULL DEFAULT 1,
    lease_expires_at TIMESTAMPTZ NOT NULL,
    last_success_at TIMESTAMPTZ
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    tenant_seq BIGINT NOT NULL, -- Serialized via pg_advisory_xact_lock(hashtext('audit:' || tenant_id::text))
    actor_id UUID,
    action TEXT NOT NULL,
    payload JSONB NOT NULL,
    prev_hash CHAR(64) NOT NULL,
    entry_hash CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, tenant_seq)
);
```

---

## 2. Fail-Closed RLS Policy & Bootstrap `SECURITY DEFINER` Functions
Applied on every tenant-scoped table (`vault_keys`, `virtual_keys`, `semantic_cache_entries`, `rag_doc_chunks`, `usage_events`, `usage_rollups_hourly`, `anomalies`, `alert_configs`, `outbox_events`, `audit_logs`):
```sql
ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON usage_events
    USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);

-- Immutability trigger on audit_logs (blocks UPDATE/DELETE even for table owners)
CREATE OR REPLACE FUNCTION forbid_audit_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_audit_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();
```

### Bootstrap Lookups Under `FORCE RLS` (No `BYPASSRLS` on App Roles)
1. **`resolve_virtual_key_by_hash(p_sha256 CHAR(64))`** (`SECURITY DEFINER`, owned by migration admin): Returns single row `(tenant_id, virtual_key_id, is_revoked, routing_policy, caps...)` so `proxy-gateway` learns `tenant_id` safely before binding `SET LOCAL app.current_tenant`.
2. **`resolve_user_memberships(p_issuer TEXT, p_sub TEXT)`** (`SECURITY DEFINER`): Returns `(user_id, tenant_id, role)` during OIDC login.
3. **`claim_outbox_batch(p_limit INT)`** (`SECURITY DEFINER`): Performs `SELECT ... FOR UPDATE SKIP LOCKED` across `outbox_events` and returns tenant-tagged rows so `worker-cron` immediately sets `SET LOCAL app.current_tenant = row.tenant_id` before executing each handler.
4. **Tenant Onboarding (`create_tenant_with_owner(...)`):** Sets `SET LOCAL app.current_tenant = new_tenant_id` inside the creation transaction right after `INSERT INTO tenants` before inserting `tenant_memberships`.


---

## 3. Migrations `004_user_auth` & `005_crud_and_sessions` (Phase 6–8 Additions)

Added first-class password authentication, persistent RS256 signing keys, cross-restart JWT revocations, key lifecycle metadata, and RLS-protected team invitations:

- **`users` updates (`004_user_auth`):** Added `password_hash TEXT`, `full_name TEXT`, and unique normalized email index so SaaS users sign up directly alongside OIDC principals.
- **`virtual_keys` updates (`005_crud_and_sessions`):** Added `expires_at TIMESTAMPTZ` and `rotated_at TIMESTAMPTZ`.
- **`system_signing_keys`:** Persists `{ id ('active-session-jwt'), private_pem, public_pem, created_at }` in PostgreSQL so JWKS survives container restarts without invalidating active `brim_session` cookies.
- **`revoked_jwts` & `user_revocations`:** Backs `POST /auth/logout` (`jti` UUID blocklist) and `POST /auth/logout-all` / password changes (`revoked_before` microsecond timestamp), synchronized with Valkey (`brm:revoked_jti:*`, `brm:urev:*`) across replicas.
- **`pending_invites` (`FORCE RLS` enabled):** Tenant-isolated `(tenant_id, email, role, invited_by)` table storing pending invitations with explicit consent acceptance (`GET /api/v1/tenants/my-invites` -> `POST /api/v1/tenants/invites/accept`).
- **`get_user_companies(p_user_id UUID)` (`SECURITY DEFINER`):** Resolves all workspaces a user belongs to safely under `FORCE RLS`.
