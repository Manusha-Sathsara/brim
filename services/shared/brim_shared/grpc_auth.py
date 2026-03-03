import time
from collections import OrderedDict
from typing import Any, Callable

import grpc

from brim_shared.hmac_auth import sign_internal, verify_internal


def sign_grpc_metadata(secret: str, method: str = "grpc-rpc", ts: int | None = None) -> list[tuple[str, str]]:
    """Produce `x-service-signature` metadata bound to the RPC method."""
    return [("x-service-signature", sign_internal(secret, method.encode(), ts=ts))]


