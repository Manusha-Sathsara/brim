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

