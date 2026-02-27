from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Query, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_tenant_role
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from brim_worker.rollups import ingest_usage_events

router = APIRouter(prefix="/api/v1", tags=["usage"])


