from html import escape
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_tenant_role
from app.rag.citation_verifier import verify_citations
from app.rag.retriever import hybrid_retrieve_chunks, index_rag_chunk
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1/rag", tags=["rag"])


class IndexRagDocRequest(BaseModel):
    source_type: Literal["ARCH_DOC", "PR_DEPLOY", "ANOMALY_SUMMARY"]
    source_ref: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=5, max_length=8000)


