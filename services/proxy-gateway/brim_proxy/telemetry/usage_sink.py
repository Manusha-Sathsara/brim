import time
from collections import deque
from typing import Any

import grpc

from brim_shared.grpc_auth import sign_grpc_metadata
from brim_shared.proto import internal_pb2, internal_pb2_grpc

_STREAM_METHOD = "/brim.v1.TelemetryIngestService/StreamUsageEvents"


class UsageSink:
    """Bounded buffered telemetry sink reusing a persistent HTTP/2 gRPC channel."""

