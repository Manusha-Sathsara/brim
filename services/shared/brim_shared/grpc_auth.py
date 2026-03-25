import time
from collections import OrderedDict
from typing import Any, Callable

import grpc

from brim_shared.hmac_auth import sign_internal, verify_internal


def sign_grpc_metadata(secret: str, method: str = "grpc-rpc", ts: int | None = None) -> list[tuple[str, str]]:
    """Produce `x-service-signature` metadata bound to the RPC method."""
    return [("x-service-signature", sign_internal(secret, method.encode(), ts=ts))]


def _make_deny_handler(req_streaming: bool, resp_streaming: bool) -> grpc.RpcMethodHandler:
    async def _abort_unary(_request: Any, context: grpc.aio.ServicerContext) -> None:
        await context.abort(grpc.StatusCode.UNAUTHENTICATED, "Invalid internal HMAC signature")

    async def _abort_stream(request_iterator: Any, context: grpc.aio.ServicerContext) -> None:
        await context.abort(grpc.StatusCode.UNAUTHENTICATED, "Invalid internal HMAC signature")

    if req_streaming and not resp_streaming:
        return grpc.stream_unary_rpc_method_handler(_abort_stream)
    if not req_streaming and resp_streaming:
        return grpc.unary_stream_rpc_method_handler(_abort_unary)
    if req_streaming and resp_streaming:
        return grpc.stream_stream_rpc_method_handler(_abort_stream)
    return grpc.unary_unary_rpc_method_handler(_abort_unary)


_PUBLIC_HEALTH_METHODS = frozenset({"/grpc.health.v1.Health/Check", "/grpc.health.v1.Health/Watch"})


class HmacServerInterceptor(grpc.aio.ServerInterceptor):
    """Validates `x-service-signature` metadata (`<=60s` skew + method binding + Redis/bounded nonce check)."""

    def __init__(self, secret: str, max_skew_s: int = 60, redis_client: Any = None, max_nonces: int = 10_000) -> None:
        self._secret = secret
        self._max_skew_s = max_skew_s
        self._redis = redis_client
        self._max_nonces = max_nonces
        self._seen_nonces: OrderedDict[str, float] = OrderedDict()

    async def intercept_service(
        self,
        continuation: Callable[[grpc.HandlerCallDetails], Any],
        handler_call_details: grpc.HandlerCallDetails,
    ) -> Any:
        handler = await continuation(handler_call_details)
        method = str(getattr(handler_call_details, "method", "grpc-rpc"))
        if method in _PUBLIC_HEALTH_METHODS:
            return handler
        req_stream = bool(getattr(handler, "request_streaming", False))
        resp_stream = bool(getattr(handler, "response_streaming", False))

        meta = dict(handler_call_details.invocation_metadata or [])
        sig_header = meta.get("x-service-signature", "")
        ok, nonce = verify_internal(self._secret, sig_header, method.encode(), max_skew_s=self._max_skew_s)
        if not ok or not nonce:
            return _make_deny_handler(req_stream, resp_stream)

        if self._redis is not None:
            fresh = await self._redis.set(f"brim:grpc_nonce:{nonce}", "1", ex=self._max_skew_s, nx=True)
            if not fresh:
                return _make_deny_handler(req_stream, resp_stream)
        else:
            now = time.monotonic()
            while self._seen_nonces and next(iter(self._seen_nonces.values())) < now:
                self._seen_nonces.popitem(last=False)
            if nonce in self._seen_nonces:
                return _make_deny_handler(req_stream, resp_stream)
            self._seen_nonces[nonce] = now + self._max_skew_s
            while len(self._seen_nonces) > self._max_nonces:
                self._seen_nonces.popitem(last=False)

        return handler
