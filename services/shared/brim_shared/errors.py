from dataclasses import dataclass, field
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


@dataclass
class ProblemDetailError(Exception):
    """RFC 9457 application/problem+json domain exception."""

    status: int
    code: str
    title: str
    detail: str
    instance: str = ""
    errors: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self, request_id: str = "") -> dict[str, Any]:
        slug = self.code.lower().replace("_", "-")
        body: dict[str, Any] = {
            "type": f"https://brim.dev/errors/{slug}",
            "title": self.title,
            "status": self.status,
            "code": self.code,
            "detail": self.detail,
            "instance": self.instance,
            "request_id": request_id,
        }
        if self.errors:
            body["errors"] = self.errors
        return body


def register_exception_handlers(app: FastAPI) -> None:
    """Attach RFC 9457 JSON handlers to a FastAPI app."""

    @app.exception_handler(ProblemDetailError)
    async def _handle_problem(request: Request, exc: ProblemDetailError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", request.headers.get("X-Request-Id", ""))
        if not exc.instance:
            exc.instance = request.url.path
        return JSONResponse(
            status_code=exc.status,
            content=exc.to_dict(request_id=req_id),
            media_type="application/problem+json",
        )

    @app.exception_handler(RequestValidationError)
    async def _handle_validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", request.headers.get("X-Request-Id", ""))
        err = ProblemDetailError(
            status=422,
            code="VALIDATION_FAILED",
            title="Payload validation failed",
            detail="One or more request fields failed validation.",
            instance=request.url.path,
            errors=[{"loc": list(e["loc"]), "msg": e["msg"]} for e in exc.errors()],
        )
        return JSONResponse(status_code=422, content=err.to_dict(req_id), media_type="application/problem+json")

    @app.exception_handler(StarletteHTTPException)
    async def _handle_http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        req_id = getattr(request.state, "request_id", request.headers.get("X-Request-Id", ""))
        err = ProblemDetailError(
            status=exc.status_code,
            code=f"HTTP_{exc.status_code}",
            title="HTTP error",
            detail=str(exc.detail),
            instance=request.url.path,
        )
        return JSONResponse(status_code=exc.status_code, content=err.to_dict(req_id), media_type="application/problem+json")
