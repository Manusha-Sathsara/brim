import time
import uuid

from fastapi import FastAPI, Request, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest

HTTP_REQUESTS = Counter("brim_http_requests_total", "Total HTTP requests", ["service", "method", "status"])
HTTP_LATENCY = Histogram("brim_http_duration_seconds", "HTTP request latency", ["service", "path"])


def setup_telemetry(app: FastAPI, service_name: str) -> None:
    """Attach request-id propagation and Prometheus /metrics endpoint."""

    # shortcut: in-process Prometheus metrics only; wire OTLP trace exporter when Tempo collector boots in Phase 5.
    @app.middleware("http")
    async def _metrics_middleware(request: Request, call_next) -> Response:
        req_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        request.state.request_id = req_id
        start = time.perf_counter()
        response = await call_next(request)
        elapsed = time.perf_counter() - start
        response.headers["X-Request-Id"] = req_id
        route = request.scope.get("route")
        path_label = route.path if route is not None else "unmatched"
        HTTP_REQUESTS.labels(service=service_name, method=request.method, status=str(response.status_code)).inc()
        HTTP_LATENCY.labels(service=service_name, path=path_label).observe(elapsed)
        return response

    @app.get("/metrics", include_in_schema=False)
    async def _metrics() -> Response:
        return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
