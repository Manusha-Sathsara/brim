"""16-way tenant-hash partitioned pgvector tables, FORCE RLS, and SECURITY DEFINER lookups.

Revision ID: 002_partitions_rls
Revises: 001_core
Create Date: 2025-12-31
"""
from alembic import op

revision = "002_partitions_rls"
down_revision = "001_core"
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements: list[str] = [
        """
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
        ) PARTITION BY HASH (tenant_id)
        """,
        """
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
        ) PARTITION BY HASH (tenant_id)
        """,
    ]

    for idx in range(16):
        suffix = f"p{idx:02d}"
        statements.extend([
            f"CREATE TABLE semantic_cache_entries_{suffix} PARTITION OF semantic_cache_entries FOR VALUES WITH (MODULUS 16, REMAINDER {idx})",
            f"CREATE INDEX idx_semcache_{suffix}_hnsw ON semantic_cache_entries_{suffix} USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64)",
            f"CREATE TABLE rag_doc_chunks_{suffix} PARTITION OF rag_doc_chunks FOR VALUES WITH (MODULUS 16, REMAINDER {idx})",
            f"CREATE INDEX idx_rag_{suffix}_hnsw ON rag_doc_chunks_{suffix} USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64)",
            f"CREATE INDEX idx_rag_{suffix}_tsv ON rag_doc_chunks_{suffix} USING gin (tsv)",
            f"ALTER TABLE semantic_cache_entries_{suffix} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE semantic_cache_entries_{suffix} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY tenant_isolation_{suffix}_sc ON semantic_cache_entries_{suffix} USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)",
            f"ALTER TABLE rag_doc_chunks_{suffix} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE rag_doc_chunks_{suffix} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY tenant_isolation_{suffix}_rag ON rag_doc_chunks_{suffix} USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)",
        ])

    tenant_tables = [
        "tenant_memberships",
        "vault_keys",
        "virtual_keys",
        "idempotency_keys",
        "outbox_events",
        "audit_logs",
        "semantic_cache_entries",
        "rag_doc_chunks",
    ]
    for tbl in tenant_tables:
        statements.extend([
            f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE {tbl} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY tenant_isolation_{tbl} ON {tbl} USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::uuid)",
        ])

    statements.extend([
        """
        CREATE OR REPLACE FUNCTION forbid_audit_mutation() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'audit_logs is append-only';
        END;
        $$ LANGUAGE plpgsql
        """,
        "CREATE TRIGGER trg_audit_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation()",
        """
        CREATE OR REPLACE FUNCTION resolve_virtual_key_by_hash(p_sha256 CHAR(64))
        RETURNS TABLE (
            tenant_id UUID,
            virtual_key_id UUID,
            is_revoked BOOLEAN,
            daily_cap_microcents BIGINT,
            monthly_cap_microcents BIGINT,
            rpm_limit INT,
            tpm_limit INT,
            loop_max_repeats INT,
            loop_window_seconds INT,
            semantic_cache_enabled BOOLEAN,
            cache_similarity_threshold REAL,
            cache_ttl_seconds INT,
            routing_policy JSONB
        )
        SECURITY DEFINER
        SET search_path = public
        LANGUAGE sql AS $$
            SELECT tenant_id, id, is_revoked, daily_cap_microcents, monthly_cap_microcents,
                   rpm_limit, tpm_limit, loop_max_repeats, loop_window_seconds,
                   semantic_cache_enabled, cache_similarity_threshold, cache_ttl_seconds, routing_policy
            FROM virtual_keys
            WHERE key_sha256 = p_sha256
            LIMIT 1;
        $$
        """,
        """
        CREATE OR REPLACE FUNCTION resolve_user_memberships(p_issuer TEXT, p_sub TEXT)
        RETURNS TABLE (user_id UUID, tenant_id UUID, role TEXT)
        SECURITY DEFINER
        SET search_path = public
        LANGUAGE sql AS $$
            SELECT u.id, m.tenant_id, m.role
            FROM users u
            JOIN tenant_memberships m ON m.user_id = u.id
            WHERE u.oidc_issuer = p_issuer AND u.oidc_subject = p_sub;
        $$
        """,
        """
        CREATE OR REPLACE FUNCTION claim_outbox_batch(p_limit INT DEFAULT 20, p_lock_seconds INT DEFAULT 60)
        RETURNS SETOF outbox_events
        SECURITY DEFINER
        SET search_path = public
        LANGUAGE sql AS $$
            UPDATE outbox_events
            SET status = 'PROCESSING',
                attempts = attempts + 1,
                locked_until = NOW() + make_interval(secs => p_lock_seconds)
            WHERE id IN (
                SELECT id FROM outbox_events
                WHERE (status = 'PENDING' AND available_at <= NOW())
                   OR (status = 'PROCESSING' AND locked_until <= NOW())
                ORDER BY created_at
                FOR UPDATE SKIP LOCKED
                LIMIT p_limit
            )
            RETURNING *;
        $$
        """,
        "REVOKE ALL ON FUNCTION resolve_virtual_key_by_hash(CHAR(64)), resolve_user_memberships(TEXT, TEXT), claim_outbox_batch(INT, INT) FROM PUBLIC",
        "GRANT USAGE ON SCHEMA public TO brim_app",
        "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO brim_app",
        """
        DO $$
        DECLARE idx INT;
        BEGIN
            FOR idx IN 0..15 LOOP
                EXECUTE format('REVOKE ALL ON semantic_cache_entries_p%s, rag_doc_chunks_p%s FROM brim_app', lpad(idx::text, 2, '0'), lpad(idx::text, 2, '0'));
            END LOOP;
        END $$
        """,
        "GRANT EXECUTE ON FUNCTION resolve_virtual_key_by_hash(CHAR(64)), resolve_user_memberships(TEXT, TEXT), claim_outbox_batch(INT, INT) TO brim_app",
    ])

    for stmt in statements:
        op.execute(stmt)


def downgrade() -> None:
    for stmt in [
        "DROP FUNCTION IF EXISTS claim_outbox_batch(INT, INT) CASCADE",
        "DROP FUNCTION IF EXISTS resolve_user_memberships(TEXT, TEXT) CASCADE",
        "DROP FUNCTION IF EXISTS resolve_virtual_key_by_hash(CHAR(64)) CASCADE",
        "DROP FUNCTION IF EXISTS forbid_audit_mutation() CASCADE",
        "DROP TABLE IF EXISTS rag_doc_chunks CASCADE",
        "DROP TABLE IF EXISTS semantic_cache_entries CASCADE",
    ]:
        op.execute(stmt)
