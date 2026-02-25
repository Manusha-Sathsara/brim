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


