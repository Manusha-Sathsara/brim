from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
import time
import uuid
from typing import Any

import httpx
import redis.asyncio as aioredis
from cryptography.exceptions import InvalidTag
from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

from brim_proxy.guardrails.budget_lua import BudgetDecision, BudgetManager
from brim_proxy.guardrails.loop_detector import LoopDetector
from brim_proxy.guardrails.pii_scrubber import rehydrate_pii, scrub_value_recursive
from brim_proxy.proxy.stream_tee import count_tokens_safe, prepare_streaming_payload, tee_sse_stream
from brim_proxy.store import PolicyRecord, ProxyStore
from brim_proxy.vault.ram_unwrap import RamKeyUnwrapper
from brim_shared.errors import ProblemDetailError, register_exception_handlers
from brim_shared.telemetry import setup_telemetry


def _resolve_auth_and_upstream(
    authorization: str | None,
    x_upstream_auth: str | None,
    x_policy_key: str | None,
    store: ProxyStore,
    unwrapper: RamKeyUnwrapper,
) -> tuple[PolicyRecord, str, str, str, str, str]:
    bearer = ""
    if authorization and authorization.startswith("Bearer "):
        bearer = authorization[7:].strip()

    # Composite ZERO_CUSTODY 2-line SDK format: brm_zc_<policy>:<upstream_sk>
    if bearer.startswith("brm_zc_") and ":" in bearer:
        policy_key, upstream_sk = bearer.split(":", 1)
        if not upstream_sk.strip():
            raise ProblemDetailError(401, "INVALID_KEY", "Missing upstream secret", "Composite token lacks upstream key.")
        policy = store.zero_custody_policies.get(policy_key)
        if not policy or policy.is_revoked:
            raise ProblemDetailError(401, "INVALID_KEY", "Invalid policy key", "Policy key unknown or revoked.")
        primary = policy.routing_policy["primary"]
        pk_hash = hashlib.sha256(policy_key.encode()).hexdigest()
        return policy, pk_hash, f"Bearer {upstream_sk.strip()}", primary["base_url"].rstrip("/"), primary["model"], primary.get("provider", "mock")
