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

