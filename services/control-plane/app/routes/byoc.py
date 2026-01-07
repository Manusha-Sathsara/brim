from typing import Any

from fastapi import APIRouter, Depends, Request

from app.auth.jwt_rbac import Principal, require_tenant_role

router = APIRouter(prefix="/api/v1/byoc", tags=["byoc"])


@router.get("/policy")
async def get_byoc_policy_snapshot(
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> dict[str, Any]:
    tid = str(principal.tenant_id)
    vkeys = [
        {
            "id": v["id"],
            "key_sha256": v["key_sha256"],
            "daily_cap_microcents": v["daily_cap_microcents"],
            "monthly_cap_microcents": v["monthly_cap_microcents"],
            "loop_max_repeats": v["loop_max_repeats"],
            "loop_window_seconds": v["loop_window_seconds"],
            "is_revoked": v["is_revoked"],
            "routing_policy": v["routing_policy"],
        }
        for v in request.app.state.store.virtual_keys.values()
        if v["tenant_id"] == tid
    ]
    return {"tenant_id": tid, "virtual_keys": vkeys}
