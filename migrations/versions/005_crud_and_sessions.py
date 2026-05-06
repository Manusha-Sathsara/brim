"""Add persistent JWKS, JWT revocation/session tables, pending invites, and virtual key expiry.

Revision ID: 005_crud_and_sessions
Revises: 004_user_auth
Create Date: 2026-05-06
"""
from alembic import op

revision = "005_crud_and_sessions"
down_revision = "004_user_auth"
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements = [
        "ALTER TABLE virtual_keys ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ",
        "ALTER TABLE virtual_keys ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ",
        """
        CREATE TABLE IF NOT EXISTS system_signing_keys (
            id TEXT PRIMARY KEY,
            private_pem TEXT NOT NULL,
            public_pem TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS revoked_jwts (
            jti UUID PRIMARY KEY,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at TIMESTAMPTZ NOT NULL,
            revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_revoked_jwts_exp ON revoked_jwts (expires_at)",
        """
        CREATE TABLE IF NOT EXISTS user_revocations (
            user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            revoked_before TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS pending_invites (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
            email TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('ADMIN', 'FINOPS', 'DEVELOPER', 'AUDITOR')),
            invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (tenant_id, email)
        )
        """,
        "ALTER TABLE pending_invites ENABLE ROW LEVEL SECURITY",
        "ALTER TABLE pending_invites FORCE ROW LEVEL SECURITY",
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_policies WHERE tablename = 'pending_invites' AND policyname = 'tenant_isolation_pending_invites'
            ) THEN
                CREATE POLICY tenant_isolation_pending_invites ON pending_invites
                    USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)
                    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid);
            END IF;
        END $$
        """,
        """
        CREATE OR REPLACE FUNCTION get_user_companies(p_user_id UUID)
        RETURNS TABLE (
            tenant_id UUID,
            slug TEXT,
            name TEXT,
            custody_mode TEXT,
            payload_retention_enabled BOOLEAN,
            role TEXT
        )
        SECURITY DEFINER
        SET search_path = public
        LANGUAGE sql AS $$
            SELECT t.id, t.slug, t.name, t.custody_mode, t.payload_retention_enabled, m.role
            FROM tenant_memberships m
            JOIN tenants t ON t.id = m.tenant_id
            WHERE m.user_id = p_user_id
            ORDER BY t.created_at ASC;
        $$
        """,
        """
        CREATE OR REPLACE FUNCTION claim_pending_invites(p_email TEXT, p_user_id UUID)
        RETURNS INT
        SECURITY DEFINER
        SET search_path = public
        LANGUAGE plpgsql AS $$
        DECLARE
            moved INT := 0;
        BEGIN
            INSERT INTO tenant_memberships (tenant_id, user_id, role)
            SELECT tenant_id, p_user_id, role
            FROM pending_invites
            WHERE LOWER(email) = LOWER(p_email)
            ON CONFLICT (tenant_id, user_id) DO NOTHING;
            GET DIAGNOSTICS moved = ROW_COUNT;
            DELETE FROM pending_invites WHERE LOWER(email) = LOWER(p_email);
            RETURN moved;
        END;
        $$
        """,
        "REVOKE ALL ON FUNCTION get_user_companies(UUID), claim_pending_invites(TEXT, UUID) FROM PUBLIC",
        "GRANT SELECT, INSERT, UPDATE, DELETE ON system_signing_keys, revoked_jwts, user_revocations, pending_invites TO brim_app",
        "GRANT EXECUTE ON FUNCTION get_user_companies(UUID), claim_pending_invites(TEXT, UUID) TO brim_app",
    ]
    for stmt in statements:
        op.execute(stmt)


def downgrade() -> None:
    for stmt in (
        "DROP FUNCTION IF EXISTS claim_pending_invites(TEXT, UUID) CASCADE",
        "DROP FUNCTION IF EXISTS get_user_companies(UUID) CASCADE",
        "DROP TABLE IF EXISTS pending_invites, user_revocations, revoked_jwts, system_signing_keys CASCADE",
        "ALTER TABLE virtual_keys DROP COLUMN IF EXISTS rotated_at",
        "ALTER TABLE virtual_keys DROP COLUMN IF EXISTS expires_at",
    ):
        op.execute(stmt)
