"""PostgreSQL write-through and startup hydration for control-plane auth, tenants, and keys."""
from datetime import datetime, timezone
import json
from typing import Any
import uuid

from sqlalchemy import text

from app.auth.jwt_rbac import generate_dev_jwks


async def ensure_signing_keys(pg_session_factory: Any, default_id: str = "active-session-jwt") -> tuple[bytes, bytes] | None:
    """Load or atomically initialize persistent RS256 signing keys in PostgreSQL."""
    if pg_session_factory is None:
        return None
    priv_pem, pub_pem = generate_dev_jwks()
    try:
        async with pg_session_factory() as session:
            async with session.begin():
                await session.execute(
                    text(
                        """
                        INSERT INTO system_signing_keys (id, private_pem, public_pem)
                        VALUES (:id, :priv, :pub)
                        ON CONFLICT (id) DO NOTHING
                        """
                    ),
                    {"id": default_id, "priv": priv_pem.decode("utf-8"), "pub": pub_pem.decode("utf-8")},
                )
                row = (
                    await session.execute(
                        text("SELECT private_pem, public_pem FROM system_signing_keys WHERE id = :id"),
                        {"id": default_id},
                    )
                ).fetchone()
            if row:
                return str(row[0]).encode("utf-8"), str(row[1]).encode("utf-8")
    except Exception:
        return None
    return priv_pem, pub_pem


async def hydrate_store_from_pg(pg_session_factory: Any, store: Any) -> None:
    """Populate InMemoryStore from PostgreSQL on control-plane boot."""
    if pg_session_factory is None:
        return
    try:
        async with pg_session_factory() as session:
            users_rows = (
                await session.execute(
                    text(
                        """
                        SELECT id::text, email, COALESCE(full_name, ''), password_hash
                        FROM users
                        WHERE password_hash IS NOT NULL
                        """
                    )
                )
            ).fetchall()
            for uid, email, full_name, pw_hash in users_rows:
                email_norm = str(email).strip().lower()
                store.users_by_id[uid] = {
                    "id": uid,
                    "full_name": full_name,
                    "email": email_norm,
                    "password_hash": pw_hash,
                }
                store.users_by_email[email_norm] = uid
                store.member_emails[uid] = email_norm

            tenant_rows = (
                await session.execute(
                    text(
                        """
                        SELECT id::text, slug, name, custody_mode, payload_retention_enabled
                        FROM tenants
                        """
                    )
                )
            ).fetchall()
            for tid, slug, name, custody_mode, payload_ret in tenant_rows:
                store.tenants[tid] = {
                    "id": tid,
                    "slug": slug,
                    "name": name,
                    "custody_mode": custody_mode,
                    "payload_retention_enabled": bool(payload_ret),
                }
                store.slugs.add(slug)

            for uid in list(store.users_by_id.keys()):
                comp_rows = (
                    await session.execute(
                        text("SELECT tenant_id::text, role FROM get_user_companies(:uid)"),
                        {"uid": uid},
                    )
                ).fetchall()
                for tid, role in comp_rows:
                    store.memberships[(tid, uid)] = role

