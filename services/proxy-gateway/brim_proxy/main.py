import asyncio
from contextlib import asynccontextmanager, suppress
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

from brim_proxy.cache.semantic_cache import SemanticCacheManager, stream_cached_sse
from brim_proxy.guardrails.budget_lua import BudgetDecision, BudgetManager
from brim_proxy.guardrails.loop_detector import LoopDetector
from brim_proxy.guardrails.pii_scrubber import rehydrate_pii, scrub_value_recursive
from brim_proxy.proxy.stream_tee import count_tokens_safe, prepare_streaming_payload, tee_sse_stream
from brim_proxy.routing.circuit_breaker import CircuitBreakerRegistry
from brim_proxy.routing.router import CandidateRoute, select_candidate_routes
from brim_proxy.store import PolicyRecord, ProxyStore
from brim_proxy.telemetry.usage_sink import UsageSink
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

    # Explicit ZERO_CUSTODY headers: X-Brim-Policy-Key (or Bearer policy key) + X-Upstream-Authorization
    zc_key = x_policy_key or bearer
    if x_upstream_auth and zc_key in store.zero_custody_policies:
        if not x_upstream_auth.strip():
            raise ProblemDetailError(401, "INVALID_KEY", "Missing upstream secret", "Empty X-Upstream-Authorization.")
        policy = store.zero_custody_policies[zc_key]
        if policy.is_revoked:
            raise ProblemDetailError(401, "INVALID_KEY", "Invalid policy key", "Policy key unknown or revoked.")
        primary = policy.routing_policy["primary"]
        pk_hash = hashlib.sha256(zc_key.encode()).hexdigest()
        return policy, pk_hash, x_upstream_auth, primary["base_url"].rstrip("/"), primary["model"], primary.get("provider", "mock")

    if not bearer:
        raise ProblemDetailError(401, "UNAUTHORIZED", "Missing Bearer key", "Provide Brim virtual or policy key.")

    vk_sha = hashlib.sha256(bearer.encode()).hexdigest()
    policy = store.virtual_keys.get(vk_sha)
    if not policy or policy.is_revoked:
        raise ProblemDetailError(401, "INVALID_KEY", "Invalid virtual key", "Virtual key unknown or revoked.")

    primary = policy.routing_policy["primary"]
    vk_rec = store.vault_keys.get(str(primary["vault_key_id"]))
    if not vk_rec:
        raise ProblemDetailError(503, "VAULT_KEY_MISSING", "Missing upstream key", "Configured vault key unavailable.")
    if vk_rec["tenant_id"] != policy.tenant_id:
        raise ProblemDetailError(403, "KEY_TENANT_MISMATCH", "Key ownership mismatch", "Vault key does not belong to tenant.")
    wrapped = vk_rec["wrapped"]
    try:
        secret = unwrapper.unwrap(
            policy.tenant_id, vk_rec["id"], wrapped.key_version, wrapped.wrapped_dek, wrapped.ciphertext, wrapped.nonce
        )
    except InvalidTag as exc:
        raise ProblemDetailError(403, "KEY_TENANT_MISMATCH", "Key decryption failed", "AAD verification failed.") from exc
    return policy, vk_sha, f"Bearer {secret}", vk_rec["custom_base_url"], primary["model"], vk_rec["provider"]


def _daily_pii_salt(pepper: bytes, tenant_id: uuid.UUID) -> bytes:
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return hmac.new(pepper, f"{tenant_id}:{day}".encode(), hashlib.sha256).digest()


def _safe_json_or_passthrough(resp: httpx.Response, headers: dict[str, str]) -> Response:
    try:
        return JSONResponse(status_code=resp.status_code, content=resp.json(), headers=headers)
    except ValueError:
        safe_headers = {**headers, "X-Content-Type-Options": "nosniff"}
        return Response(content=resp.content, status_code=resp.status_code, media_type="text/plain", headers=safe_headers)


async def _reconcile_safe(budget: BudgetManager | None, policy: PolicyRecord, decision: BudgetDecision | None, est: int, actual: int) -> int:
    if budget is None or decision is None:
        return max(0, min(policy.daily_cap_microcents, policy.monthly_cap_microcents) - actual)
    new_day, new_mon = await budget.reconcile(policy.virtual_key_id, est, actual, decision.day_key, decision.mon_key)
    return max(0, min(policy.daily_cap_microcents - new_day, policy.monthly_cap_microcents - new_mon))


def _unwrap_route_auth(
    policy: PolicyRecord,
    route: CandidateRoute,
    static_upstream_auth: str | None,
    store: ProxyStore,
    unwrapper: RamKeyUnwrapper,
) -> str:
    if static_upstream_auth is not None:
        return static_upstream_auth
    vk_rec = store.vault_keys.get(str(route.vault_key_id))
    if not vk_rec:
        raise ProblemDetailError(503, "VAULT_KEY_MISSING", "Missing upstream key", "Configured vault key unavailable.")
    if vk_rec["tenant_id"] != policy.tenant_id:
        raise ProblemDetailError(403, "KEY_TENANT_MISMATCH", "Key ownership mismatch", "Vault key does not belong to tenant.")
    wrapped = vk_rec["wrapped"]
    try:
        secret = unwrapper.unwrap(
            policy.tenant_id, vk_rec["id"], wrapped.key_version, wrapped.wrapped_dek, wrapped.ciphertext, wrapped.nonce
        )
    except InvalidTag as exc:
        raise ProblemDetailError(403, "KEY_TENANT_MISMATCH", "Key decryption failed", "AAD verification failed.") from exc
    return f"Bearer {secret}"


def _record_usage_event(app: FastAPI, event: dict[str, Any]) -> None:
    app.state.store.usage_buffer.append(event)
    if app.state.usage_sink is not None:
        app.state.usage_sink.enqueue(event)


def create_proxy_app(
    kek_priv_pem: bytes,
    store: ProxyStore | None = None,
    upstream_client: httpx.AsyncClient | None = None,
    redis_client: aioredis.Redis | None = None,
    pii_pepper: bytes | None = None,
    cache_manager: SemanticCacheManager | None = None,
    breaker_registry: CircuitBreakerRegistry | None = None,
    usage_sink: UsageSink | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        flush_task: asyncio.Task[None] | None = None
        if app.state.usage_sink is not None:
            async def _flush_loop() -> None:
                while True:
                    await asyncio.sleep(0.5)
                    with suppress(Exception):
                        await app.state.usage_sink.flush_now()

            flush_task = asyncio.create_task(_flush_loop())
        try:
            yield
        finally:
            if flush_task is not None:
                flush_task.cancel()
                with suppress(asyncio.CancelledError):
                    await flush_task
            if app.state.usage_sink is not None:
                with suppress(Exception):
                    await app.state.usage_sink.flush_now()
                    await app.state.usage_sink.aclose()

    app = FastAPI(title="Brim Proxy Gateway", version="0.1.0", lifespan=lifespan)
    setup_telemetry(app, "proxy-gateway")
    register_exception_handlers(app)

    app.state.store = store or ProxyStore()
    app.state.unwrapper = RamKeyUnwrapper(kek_priv_pem)
    app.state.upstream = upstream_client or httpx.AsyncClient(timeout=30.0)
    app.state.redis = redis_client
    app.state.budget = BudgetManager(redis_client) if redis_client is not None else None
    app.state.loop_detector = LoopDetector(redis_client) if redis_client is not None else None
    app.state.cache_manager = cache_manager
    app.state.breakers = breaker_registry or CircuitBreakerRegistry()
    app.state.pii_pepper = pii_pepper or os.environ.get("BRIM_PII_PEPPER", "dev-pii-pepper").encode()
    app.state.usage_sink = usage_sink

    @app.get("/health/live")
    async def health_live() -> dict[str, str]:
        return {"status": "alive"}

    @app.get("/health/ready")
    async def health_ready() -> dict[str, str]:
        return {"status": "ready"}

    @app.post("/v1/chat/completions")
    async def proxy_chat(
        request: Request,
        authorization: str | None = Header(default=None),
        x_upstream_authorization: str | None = Header(default=None, alias="X-Upstream-Authorization"),
        x_brim_policy_key: str | None = Header(default=None, alias="X-Brim-Policy-Key"),
        x_brim_session_id: str | None = Header(default=None, alias="X-Brim-Session-Id"),
        x_brim_cache: str = Header(default="auto", alias="X-Brim-Cache"),
        x_brim_route_hint: str = Header(default="auto", alias="X-Brim-Route-Hint"),
    ) -> Any:
        t0 = time.perf_counter()
        policy, vk_sha, upstream_auth, base_url, default_model, provider = _resolve_auth_and_upstream(
            authorization, x_upstream_authorization, x_brim_policy_key, app.state.store, app.state.unwrapper
        )
        payload = await request.json()
        if not isinstance(payload, dict):
            raise ProblemDetailError(422, "VALIDATION_FAILED", "Invalid JSON body", "JSON object required.")
        raw_messages = payload.get("messages")
        if not isinstance(raw_messages, list):
            raise ProblemDetailError(422, "VALIDATION_FAILED", "Invalid messages", "`messages` must be a list.")

        raw_max = payload.get("max_tokens")
        if raw_max is not None:
            if isinstance(raw_max, bool):
                raise ProblemDetailError(422, "VALIDATION_FAILED", "Invalid max_tokens", "`max_tokens` must be an integer.")
            try:
                parsed_max = int(raw_max)
            except (TypeError, ValueError) as exc:
                raise ProblemDetailError(422, "VALIDATION_FAILED", "Invalid max_tokens", "`max_tokens` must be an integer.") from exc
            if parsed_max < 0:
                raise ProblemDetailError(422, "VALIDATION_FAILED", "Invalid max_tokens", "`max_tokens` must be >= 0.")
            est_out_tokens = min(parsed_max, 4096)
        else:
            est_out_tokens = 4096

        model = payload.get("model") or default_model
        prompt_text = json.dumps(raw_messages, sort_keys=True)

        if app.state.loop_detector is not None:
            sys_prompt = " ".join(str(m.get("content", "")) for m in raw_messages if isinstance(m, dict) and m.get("role") == "system")
            client_ip = request.client.host if request.client else "unknown"
            ok_loop = await app.state.loop_detector.check_and_record(
                policy.virtual_key_id,
                x_brim_session_id,
                prompt_text,
                fallback_ctx=f"{sys_prompt}:{client_ip}",
                max_repeats=policy.loop_max_repeats,
                window_s=policy.loop_window_seconds,
            )
            if not ok_loop:
                raise ProblemDetailError(429, "LOOP_DETECTED", "Runaway loop blocked", "Repeated prompt threshold exceeded.")

        salt = _daily_pii_salt(app.state.pii_pepper, policy.tenant_id)
        reverse_map: dict[str, str] = {}
        scrubbed_messages = scrub_value_recursive(raw_messages, salt, reverse_map)
        payload_out = {**payload, "messages": scrubbed_messages}

        # Select initial routes BEFORE cache lookup so cache model key matches chosen tier.
        candidates = select_candidate_routes(
            policy,
            route_hint=x_brim_route_hint,
            prompt_chars=len(prompt_text),
            requested_model=payload.get("model"),
            breakers=app.state.breakers,
            store_vault_keys=app.state.store.vault_keys,
        )
        initial_model = candidates[0].model if candidates else model
        initial_provider = candidates[0].provider if candidates else provider

        # Check live Redis revocation (and remaining cap) before serving cached replies.
        cache_hit_rem = min(policy.daily_cap_microcents, policy.monthly_cap_microcents)
        if app.state.budget is not None:
            pre_check = await app.state.budget.reserve(
                policy.virtual_key_id, vk_sha, 0, policy.daily_cap_microcents, policy.monthly_cap_microcents
            )
            if not pre_check.allowed:
                status = 401 if pre_check.reason == "KEY_REVOKED" else 429
                raise ProblemDetailError(status, pre_check.reason, "Request blocked by policy", f"Policy rejected: {pre_check.reason}")
            cache_hit_rem = pre_check.remaining_microcents

        # 3. Two-tier Semantic Cache lookup (after loop, revocation, & PII scrubbing)
        cache_scope = None
        cache_vec = None
        if app.state.cache_manager is not None and policy.semantic_cache_enabled and x_brim_cache != "bypass":
            hit, cache_scope, cache_vec = await app.state.cache_manager.lookup(
                policy.tenant_id,
                policy.virtual_key_id,
                payload_out,
                initial_model,
                similarity_threshold=policy.cache_similarity_threshold,
            )
            if hit is not None:
                hit_payload = json.loads(json.dumps(hit.response_payload))
                if reverse_map and isinstance(hit_payload.get("choices"), list):
                    for ch in hit_payload["choices"]:
                        msg = ch.get("message")
                        if isinstance(msg, dict) and isinstance(msg.get("content"), str):
                            msg["content"] = rehydrate_pii(msg["content"], reverse_map)
                saved = app.state.store.compute_cost_microcents(initial_model, hit.tokens_saved, 0)
                _record_usage_event(
                    app,
                    {
                        "id": str(uuid.uuid4()),
                        "tenant_id": str(policy.tenant_id),
                        "virtual_key_id": str(policy.virtual_key_id),
                        "provider": initial_provider,
                        "model": initial_model,
                        "cache_status": hit.cache_status,
                        "prompt_tokens": 0,
                        "completion_tokens": 0,
                        "cost_microcents": 0,
                        "saved_microcents": saved,
                        "gateway_overhead_ms": int((time.perf_counter() - t0) * 1000),
                    },
                )
                hit_headers = {
                    "X-Brim-Cache-Status": hit.cache_status,
                    "X-Brim-Provider-Used": f"{initial_provider}/{initial_model}",
                    "X-Brim-Cost-Microcents": "0",
                    "X-Brim-Budget-Remaining-Microcents": str(cache_hit_rem),
                }
                if payload_out.get("stream"):
                    return StreamingResponse(stream_cached_sse(hit_payload), media_type="text/event-stream", headers=hit_headers)
                return JSONResponse(status_code=200, content=hit_payload, headers=hit_headers)

        if not candidates:
            raise ProblemDetailError(503, "NO_HEALTHY_UPSTREAM", "All upstream providers unavailable", "Circuit breakers open.")

        prompt_tokens_est = count_tokens_safe(prompt_text)
        est_cost = app.state.store.compute_cost_microcents(initial_model, prompt_tokens_est, est_out_tokens)

        decision: BudgetDecision | None = None
        if app.state.budget is not None:
            decision = await app.state.budget.reserve(
                policy.virtual_key_id, vk_sha, est_cost, policy.daily_cap_microcents, policy.monthly_cap_microcents
            )
            if not decision.allowed:
                status = 401 if decision.reason == "KEY_REVOKED" else 429
                raise ProblemDetailError(status, decision.reason, "Request blocked by policy", f"Policy rejected: {decision.reason}")

        static_zc_auth = upstream_auth if policy.custody_mode == "ZERO_CUSTODY" else None

        if payload_out.get("stream"):
            upstream_resp: httpx.Response | None = None
            chosen_stream_route = candidates[0]
            for idx, route in enumerate(candidates):
                try:
                    route_auth = _unwrap_route_auth(policy, route, static_zc_auth, app.state.store, app.state.unwrapper)
                except ProblemDetailError:
                    await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
                    raise
                fwd_payload = prepare_streaming_payload({**payload_out, "model": route.model})
                req = app.state.upstream.build_request(
                    "POST",
                    f"{route.base_url}/chat/completions",
                    json=fwd_payload,
                    headers={"Authorization": route_auth, "Content-Type": "application/json"},
                )
                has_next = idx < len(candidates) - 1
                try:
                    upstream_resp = await app.state.upstream.send(req, stream=True)
                except httpx.HTTPError as exc:
                    app.state.breakers.record_failure(route.target_id)
                    if has_next and "timeout" in route.trigger_on:
                        continue
                    await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
                    raise ProblemDetailError(502, "UPSTREAM_ERROR", "Upstream request failed", "Upstream unreachable.") from exc

                is_trigger = (upstream_resp.status_code == 429 and "429" in route.trigger_on) or (
                    upstream_resp.status_code >= 500 and "5xx" in route.trigger_on
                )
                if upstream_resp.status_code == 429 or upstream_resp.status_code >= 500:
                    app.state.breakers.record_failure(route.target_id)
                    if has_next and is_trigger:
                        await upstream_resp.aread()
                        await upstream_resp.aclose()
                        continue
                else:
                    app.state.breakers.record_success(route.target_id)
                chosen_stream_route = route
                break

            assert upstream_resp is not None
            s_model = chosen_stream_route.model
            s_provider = chosen_stream_route.provider
            if upstream_resp.status_code >= 400:
                await upstream_resp.aread()
                await upstream_resp.aclose()
                rem = await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
                return _safe_json_or_passthrough(
                    upstream_resp,
                    {"X-Brim-Cache-Status": "MISS", "X-Brim-Provider-Used": f"{s_provider}/{s_model}", "X-Brim-Cost-Microcents": "0", "X-Brim-Budget-Remaining-Microcents": str(rem)},
                )

            overhead_ms = int((time.perf_counter() - t0) * 1000)

            async def _record_stream(in_tok: int, out_tok: int, _text: str) -> None:
                cost = app.state.store.compute_cost_microcents(s_model, in_tok, out_tok)
                await _reconcile_safe(app.state.budget, policy, decision, est_cost, cost)
                _record_usage_event(
                    app,
                    {
                        "id": str(uuid.uuid4()),
                        "tenant_id": str(policy.tenant_id),
                        "virtual_key_id": str(policy.virtual_key_id),
                        "provider": s_provider,
                        "model": s_model,
                        "cache_status": "MISS",
                        "prompt_tokens": in_tok,
                        "completion_tokens": out_tok,
                        "cost_microcents": cost,
                        "gateway_overhead_ms": overhead_ms,
                    },
                )

            return StreamingResponse(
                tee_sse_stream(upstream_resp, prompt_tokens_est, _record_stream, reverse_map=reverse_map or None),
                status_code=upstream_resp.status_code,
                media_type="text/event-stream",
                headers={"X-Brim-Cache-Status": "MISS", "X-Brim-Provider-Used": f"{s_provider}/{s_model}"},
            )

        resp: httpx.Response | None = None
        chosen_route = candidates[0]
        for idx, route in enumerate(candidates):
            try:
                route_auth = _unwrap_route_auth(policy, route, static_zc_auth, app.state.store, app.state.unwrapper)
            except ProblemDetailError:
                await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
                raise
            route_payload = {**payload_out, "model": route.model}
            has_next = idx < len(candidates) - 1
            try:
                resp = await app.state.upstream.post(
                    f"{route.base_url}/chat/completions",
                    json=route_payload,
                    headers={"Authorization": route_auth, "Content-Type": "application/json"},
                )
            except httpx.HTTPError as exc:
                app.state.breakers.record_failure(route.target_id)
                if has_next and "timeout" in route.trigger_on:
                    continue
                await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
                raise ProblemDetailError(502, "UPSTREAM_ERROR", "Upstream request failed", "Upstream unreachable.") from exc

            is_trigger = (resp.status_code == 429 and "429" in route.trigger_on) or (
                resp.status_code >= 500 and "5xx" in route.trigger_on
            )
            if resp.status_code == 429 or resp.status_code >= 500:
                app.state.breakers.record_failure(route.target_id)
                if has_next and is_trigger:
                    continue
            else:
                app.state.breakers.record_success(route.target_id)
            chosen_route = route
            break

        assert resp is not None
        model = chosen_route.model
        provider = chosen_route.provider
        overhead_ms = int((time.perf_counter() - t0) * 1000)
        if resp.status_code >= 400:
            rem = await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
            return _safe_json_or_passthrough(
                resp,
                {"X-Brim-Cache-Status": "MISS", "X-Brim-Provider-Used": f"{provider}/{model}", "X-Brim-Cost-Microcents": "0", "X-Brim-Budget-Remaining-Microcents": str(rem)},
            )

        try:
            data = resp.json()
        except ValueError:
            rem = await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
            return _safe_json_or_passthrough(resp, {"X-Brim-Cache-Status": "MISS", "X-Brim-Provider-Used": f"{provider}/{model}", "X-Brim-Cost-Microcents": "0", "X-Brim-Budget-Remaining-Microcents": str(rem)})

        usage = data.get("usage") or {}
        in_tok = int(usage.get("prompt_tokens", prompt_tokens_est))
        out_tok = int(usage.get("completion_tokens", 0))
        cost = app.state.store.compute_cost_microcents(model, in_tok, out_tok)
        remaining = await _reconcile_safe(app.state.budget, policy, decision, est_cost, cost)

        if app.state.cache_manager is not None and cache_scope is not None and x_brim_cache != "bypass":
            scoped_store = {**cache_scope, "model": chosen_route.model}
            await app.state.cache_manager.store(
                policy.tenant_id,
                policy.virtual_key_id,
                scoped_store,
                cache_vec,
                data,
                tokens_saved=in_tok + out_tok,
            )

        if reverse_map and isinstance(data.get("choices"), list):
            for ch in data["choices"]:
                msg = ch.get("message")
                if isinstance(msg, dict) and isinstance(msg.get("content"), str):
                    msg["content"] = rehydrate_pii(msg["content"], reverse_map)

        _record_usage_event(
            app,
            {
                "id": str(uuid.uuid4()),
                "tenant_id": str(policy.tenant_id),
                "virtual_key_id": str(policy.virtual_key_id),
                "provider": provider,
                "model": model,
                "cache_status": "MISS",
                "prompt_tokens": in_tok,
                "completion_tokens": out_tok,
                "cost_microcents": cost,
                "gateway_overhead_ms": overhead_ms,
            },
        )
        return JSONResponse(
            status_code=resp.status_code,
            content=data,
            headers={
                "X-Brim-Cache-Status": "MISS",
                "X-Brim-Provider-Used": f"{provider}/{model}",
                "X-Brim-Cost-Microcents": str(cost),
                "X-Brim-Budget-Remaining-Microcents": str(remaining),
            },
        )

    @app.post("/v1/embeddings")
    async def proxy_embeddings(
        request: Request,
        authorization: str | None = Header(default=None),
        x_upstream_authorization: str | None = Header(default=None, alias="X-Upstream-Authorization"),
        x_brim_policy_key: str | None = Header(default=None, alias="X-Brim-Policy-Key"),
    ) -> Any:
        t0 = time.perf_counter()
        policy, vk_sha, upstream_auth, base_url, default_model, provider = _resolve_auth_and_upstream(
            authorization, x_upstream_authorization, x_brim_policy_key, app.state.store, app.state.unwrapper
        )
        payload = await request.json()
        if not isinstance(payload, dict) or "input" not in payload:
            raise ProblemDetailError(422, "VALIDATION_FAILED", "Invalid embeddings body", "`input` field is required.")

        model = payload.get("model") or default_model
        salt = _daily_pii_salt(app.state.pii_pepper, policy.tenant_id)
        reverse_map: dict[str, str] = {}
        scrubbed_input = scrub_value_recursive(payload["input"], salt, reverse_map)
        payload_out = {**payload, "input": scrubbed_input}

        in_est = count_tokens_safe(json.dumps(payload["input"]))
        est_cost = app.state.store.compute_cost_microcents(model, in_est, 0)

        decision: BudgetDecision | None = None
        if app.state.budget is not None:
            decision = await app.state.budget.reserve(
                policy.virtual_key_id, vk_sha, est_cost, policy.daily_cap_microcents, policy.monthly_cap_microcents
            )
            if not decision.allowed:
                status = 401 if decision.reason == "KEY_REVOKED" else 429
                raise ProblemDetailError(status, decision.reason, "Request blocked by policy", f"Policy rejected: {decision.reason}")

        try:
            resp = await app.state.upstream.post(
                f"{base_url}/embeddings",
                json=payload_out,
                headers={"Authorization": upstream_auth, "Content-Type": "application/json"},
            )
        except httpx.HTTPError as exc:
            await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
            raise ProblemDetailError(502, "UPSTREAM_ERROR", "Upstream request failed", "Upstream unreachable.") from exc

        if resp.status_code >= 400:
            rem = await _reconcile_safe(app.state.budget, policy, decision, est_cost, 0)
            return _safe_json_or_passthrough(resp, {"X-Brim-Cache-Status": "MISS", "X-Brim-Provider-Used": f"{provider}/{model}", "X-Brim-Cost-Microcents": "0", "X-Brim-Budget-Remaining-Microcents": str(rem)})

        data = resp.json()
        in_tok = int((data.get("usage") or {}).get("prompt_tokens", in_est))
        cost = app.state.store.compute_cost_microcents(model, in_tok, 0)
        rem = await _reconcile_safe(app.state.budget, policy, decision, est_cost, cost)
        _record_usage_event(
            app,
            {
                "id": str(uuid.uuid4()),
                "tenant_id": str(policy.tenant_id),
                "virtual_key_id": str(policy.virtual_key_id),
                "provider": provider,
                "model": model,
                "cache_status": "MISS",
                "prompt_tokens": in_tok,
                "completion_tokens": 0,
                "cost_microcents": cost,
                "gateway_overhead_ms": int((time.perf_counter() - t0) * 1000),
            },
        )
        return JSONResponse(
            status_code=resp.status_code,
            content=data,
            headers={
                "X-Brim-Cache-Status": "MISS",
                "X-Brim-Provider-Used": f"{provider}/{model}",
                "X-Brim-Cost-Microcents": str(cost),
                "X-Brim-Budget-Remaining-Microcents": str(rem),
            },
        )

    return app
