"""Core ACID tables, vault, virtual keys, outbox, cron leases, and audit logs.

Revision ID: 001_core
Revises:
Create Date: 2025-12-30
"""
import os

from alembic import op

revision = "001_core"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    app_pw = os.environ.get("BRIM_APP_DB_PASSWORD", "brim_app_password").replace("'", "''")
    statements = [
        "CREATE EXTENSION IF NOT EXISTS vector",
        "CREATE EXTENSION IF NOT EXISTS pgcrypto",
        f"""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brim_app') THEN
                CREATE ROLE brim_app LOGIN PASSWORD '{app_pw}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
            END IF;
        END $$
        """,
        """
        CREATE TABLE tenants (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            slug TEXT UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,48}$'),
            name TEXT NOT NULL,
            custody_mode TEXT NOT NULL DEFAULT 'ENVELOPE_VAULT'
                CHECK (custody_mode IN ('ZERO_CUSTODY', 'ENVELOPE_VAULT', 'BYOC_SELF_HOSTED')),
            payload_retention_enabled BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
        """
        CREATE TABLE users (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            oidc_issuer TEXT NOT NULL,
            oidc_subject TEXT NOT NULL,
            email TEXT NOT NULL,
            UNIQUE (oidc_issuer, oidc_subject)
        )
        """,
        """
        CREATE TABLE tenant_memberships (
            tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            role TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'FINOPS', 'DEVELOPER', 'AUDITOR')),
            PRIMARY KEY (tenant_id, user_id)
        )
        """,
        """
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
        )
        """,
        """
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
            routing_policy JSONB NOT NULL,
            is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
        """
        CREATE TABLE model_pricing (
            provider TEXT NOT NULL,
            model TEXT NOT NULL,
            input_microcents_per_1m BIGINT NOT NULL,
            output_microcents_per_1m BIGINT NOT NULL,
            effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (provider, model, effective_from)
        )
        """,
        """
        CREATE TABLE idempotency_keys (
            tenant_id UUID NOT NULL,
            idem_key TEXT NOT NULL,
            request_sha256 CHAR(64) NOT NULL,
            response_status INT NOT NULL,
            response_body JSONB NOT NULL,
            expires_at TIMESTAMPTZ NOT NULL,
            PRIMARY KEY (tenant_id, idem_key)
        )
        """,
        """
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
        )
        """,
        "CREATE INDEX idx_outbox_pending ON outbox_events (status, available_at) WHERE status IN ('PENDING', 'PROCESSING')",
        """
        CREATE TABLE cron_leases (
            job_name TEXT PRIMARY KEY,
            holder_id TEXT NOT NULL,
            fencing_token BIGINT NOT NULL DEFAULT 1,
            lease_expires_at TIMESTAMPTZ NOT NULL,
            last_success_at TIMESTAMPTZ
        )
        """,
        """
        CREATE TABLE audit_logs (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL,
            tenant_seq BIGINT NOT NULL,
            actor_id UUID,
            action TEXT NOT NULL,
            payload JSONB NOT NULL,
            prev_hash CHAR(64) NOT NULL,
            entry_hash CHAR(64) NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (tenant_id, tenant_seq)
        )
        """,
    ]
    for stmt in statements:
        op.execute(stmt)


def downgrade() -> None:
    op.execute(
        "DROP TABLE IF EXISTS audit_logs, cron_leases, outbox_events, idempotency_keys, "
        "model_pricing, virtual_keys, vault_keys, tenant_memberships, users, tenants CASCADE"
    )
