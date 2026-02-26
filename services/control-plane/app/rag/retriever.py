from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from brim_shared.db import tenant_scoped_session


async def index_rag_chunk(
    session_factory: async_sessionmaker[AsyncSession],
    tenant_id: UUID,
    source_type: str,
    source_ref: str,
    content: str,
    embedding: list[float],
) -> str:
    vec_lit = "[" + ",".join(f"{x:.6f}" for x in embedding) + "]"
    async with tenant_scoped_session(session_factory, tenant_id) as session:
        row = (
            await session.execute(
                text(
                    "INSERT INTO rag_doc_chunks (tenant_id, source_type, source_ref, content, embedding) "
                    "VALUES (:tid, :stype, :sref, :content, CAST(:vec AS vector)) RETURNING id"
                ),
                {"tid": str(tenant_id), "stype": source_type, "sref": source_ref, "content": content, "vec": vec_lit},
            )
        ).first()
        assert row is not None
        return str(row[0])


async def hybrid_retrieve_chunks(
    session_factory: async_sessionmaker[AsyncSession],
    tenant_id: UUID,
    query: str,
    query_vec: list[float],
    top_k: int = 5,
    time_window_hours: int = 24,
) -> list[dict[str, Any]]:
    """Hybrid dense vector + Postgres tsvector FTS merged with Reciprocal Rank Fusion (k=60)."""
    vec_lit = "[" + ",".join(f"{x:.6f}" for x in query_vec) + "]"
    async with tenant_scoped_session(session_factory, tenant_id) as session:
        dense = (
            await session.execute(
                text(
                    "SELECT id::text, source_type, source_ref, content FROM rag_doc_chunks "
                    "WHERE tenant_id = :tid AND created_at >= NOW() - make_interval(hours => :hrs) "
                    "ORDER BY embedding <=> CAST(:vec AS vector) ASC LIMIT 15"
                ),
                {"tid": str(tenant_id), "vec": vec_lit, "hrs": time_window_hours},
            )
        ).mappings().all()

        sparse = (
            await session.execute(
                text(
                    "SELECT id::text, source_type, source_ref, content FROM rag_doc_chunks "
                    "WHERE tenant_id = :tid AND created_at >= NOW() - make_interval(hours => :hrs) "
                    "  AND tsv @@ plainto_tsquery('english', :q) "
                    "ORDER BY ts_rank(tsv, plainto_tsquery('english', :q)) DESC LIMIT 15"
                ),
                {"tid": str(tenant_id), "q": query, "hrs": time_window_hours},
            )
        ).mappings().all()

    scores: dict[str, float] = {}
    items: dict[str, dict[str, Any]] = {}
    for rank, row in enumerate(dense, start=1):
        cid = row["id"]
        scores[cid] = scores.get(cid, 0.0) + 1.0 / (60.0 + rank)
        items[cid] = dict(row)
    for rank, row in enumerate(sparse, start=1):
        cid = row["id"]
        scores[cid] = scores.get(cid, 0.0) + 1.0 / (60.0 + rank)
        items[cid] = dict(row)

    ordered = sorted(items.values(), key=lambda c: scores[c["id"]], reverse=True)
    return ordered[:top_k]
