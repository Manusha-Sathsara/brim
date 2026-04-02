"""Add local password auth profile columns to users table.

Revision ID: 004_user_auth
Revises: 003_prune_cache_fn
Create Date: 2026-04-02
"""
from alembic import op

revision = "004_user_auth"
down_revision = "003_prune_cache_fn"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for stmt in (
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()",
    ):
        op.execute(stmt)


def downgrade() -> None:
    for stmt in (
        "ALTER TABLE users DROP COLUMN IF EXISTS created_at",
        "ALTER TABLE users DROP COLUMN IF EXISTS password_hash",
        "ALTER TABLE users DROP COLUMN IF EXISTS full_name",
    ):
        op.execute(stmt)
