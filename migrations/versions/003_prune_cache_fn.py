"""SECURITY DEFINER prune_expired_semantic_cache function for FORCE RLS tables.

Revision ID: 003_prune_cache_fn
Revises: 002_partitions_rls
Create Date: 2026-03-22
"""
from alembic import op

revision = "003_prune_cache_fn"
down_revision = "002_partitions_rls"
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements = [
        """
        CREATE OR REPLACE FUNCTION prune_expired_semantic_cache()
        RETURNS INT
        SECURITY DEFINER
        SET search_path = public
        LANGUAGE plpgsql AS $$
        DECLARE
            deleted_count INT;
        BEGIN
            DELETE FROM semantic_cache_entries WHERE expires_at <= NOW();
            GET DIAGNOSTICS deleted_count = ROW_COUNT;
            RETURN deleted_count;
        END;
        $$
        """,
        "REVOKE ALL ON FUNCTION prune_expired_semantic_cache() FROM PUBLIC",
        "GRANT EXECUTE ON FUNCTION prune_expired_semantic_cache() TO brim_app",
    ]
    for stmt in statements:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS prune_expired_semantic_cache() CASCADE")
