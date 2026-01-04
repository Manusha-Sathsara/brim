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
