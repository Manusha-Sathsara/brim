from collections import Counter
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_tenant_role

router = APIRouter(prefix="/api/v1/ci", tags=["ci"])


class CandidateTrace(BaseModel):
    session_id: str = "default"
    prompt: str
    tokens: int = Field(ge=0)


class CiSimulateRequest(BaseModel):
    baseline_avg_tokens: float = Field(gt=0)
    candidate_traces: list[CandidateTrace] = Field(min_length=1, max_length=500)
    max_token_growth_pct: float = Field(default=50.0, ge=0.0)


@router.post("/simulate")
async def simulate_pr_cost(
    body: CiSimulateRequest,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER")),
) -> dict[str, Any]:
    avg_cand = sum(t.tokens for t in body.candidate_traces) / len(body.candidate_traces)
    delta_pct = round(((avg_cand - body.baseline_avg_tokens) / body.baseline_avg_tokens) * 100.0, 2)

    sig_counts = Counter((t.session_id, t.prompt.strip()) for t in body.candidate_traces)
    loops_detected = sum(1 for cnt in sig_counts.values() if cnt >= 3)

