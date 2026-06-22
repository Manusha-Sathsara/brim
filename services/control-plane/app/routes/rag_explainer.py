from html import escape
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field, field_validator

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

    @field_validator("source_ref")
    @classmethod
    def check_source_ref(cls, v: str) -> str:
        c = v.strip()
        if not c:
            raise ValueError("Source ref cannot be blank.")
        return c

    @field_validator("content")
    @classmethod
    def check_content(cls, v: str) -> str:
        c = v.strip()
        if len(c) < 5:
            raise ValueError("Incident content must contain at least 5 characters.")
        return c


class InvestigateRequest(BaseModel):
    question: str = Field(min_length=3, max_length=1000)
    time_window_hours: int = Field(default=24, ge=1, le=720)

    @field_validator("question")
    @classmethod
    def check_question(cls, v: str) -> str:
        c = v.strip()
        if len(c) < 3:
            raise ValueError("Question must contain at least 3 characters.")
        return c


def build_isolated_prompt(question: str, chunks: list[dict[str, Any]]) -> str:
    """Wrap untrusted user question and telemetry chunks in XML delimiters (OWASP LLM01)."""
    q_xml = f"<user_question>{escape(question)}</user_question>"
    c_xml = "".join(
        f"<chunk id='{escape(str(c['id']))}' ref='{escape(str(c['source_ref']))}'>{escape(str(c['content']))}</chunk>"
        for c in chunks
    )
    return f"{q_xml}\n<telemetry_chunks>{c_xml}</telemetry_chunks>"


async def _default_system_llm(isolated_prompt: str, chunks: list[dict[str, Any]]) -> dict[str, Any]:
    if not chunks:
        return {"answer": "", "citations": []}
    top = chunks[0]
    return {
        "answer": f"Grounded finding from {top['source_ref']}: {top['content'][:160]}",
        "citations": [{"chunk_id": top["id"], "quote": top["content"][:40]}],
    }


@router.post("/docs", status_code=201)
async def upload_rag_doc(
    body: IndexRagDocRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER")),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> dict[str, str]:
    tid = str(principal.tenant_id)
    store = request.app.state.store
    req_hash = hash_payload(body.model_dump())
    cached = check_idempotency(store, tid, "upload_rag_doc", idempotency_key, req_hash)
    if cached is not None:
        return cached

    if request.app.state.pg_session_factory is None:
        raise ProblemDetailError(503, "DB_UNCONFIGURED", "Database unavailable", "RAG store requires Postgres.")

    vec = await request.app.state.embedder.embed(body.content)
    cid = await index_rag_chunk(
        request.app.state.pg_session_factory,
        principal.tenant_id,  # type: ignore[arg-type]
        body.source_type,
        body.source_ref,
        body.content,
        vec,
    )
    resp = {"chunk_id": cid, "source_ref": body.source_ref}
    save_idempotency(store, tid, "upload_rag_doc", idempotency_key, req_hash, 201, resp)
    return resp


@router.post("/investigate")
async def investigate_cost_spike(
    body: InvestigateRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> dict[str, Any]:
    if request.app.state.pg_session_factory is None:
        raise ProblemDetailError(503, "DB_UNCONFIGURED", "Database unavailable", "RAG store requires Postgres.")

    q_vec = await request.app.state.embedder.embed(body.question)
    chunks = await hybrid_retrieve_chunks(
        request.app.state.pg_session_factory,
        principal.tenant_id,  # type: ignore[arg-type]
        body.question,
        q_vec,
        top_k=5,
        time_window_hours=body.time_window_hours,
    )
    if not chunks:
        return {"status": "INSUFFICIENT_TELEMETRY", "answer": "Insufficient verified telemetry.", "citations": []}

    isolated = build_isolated_prompt(body.question, chunks)
    llm_fn = request.app.state.system_llm_fn or _default_system_llm
    raw = await llm_fn(isolated, chunks)
    return verify_citations(raw, chunks)
