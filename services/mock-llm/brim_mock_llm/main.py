import json
from typing import Any

from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse, StreamingResponse


def create_mock_llm_app() -> FastAPI:
    app = FastAPI(title="Brim Mock LLM", version="0.1.0")
    app.state.last_seen_auth = ""
    app.state.last_payload = {}
    app.state.fault_status: int | None = None
    app.state.fault_non_json: bool = False

    @app.get("/health/live")
    async def health() -> dict[str, str]:
        return {"status": "alive"}

    @app.post("/v1/chat/completions")
    async def chat_completions(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> Any:
        app.state.last_seen_auth = authorization or ""
        payload = await request.json()
        app.state.last_payload = payload

        if app.state.fault_status is not None:
            if app.state.fault_non_json:
                return JSONResponse(status_code=app.state.fault_status, content="bad gateway", media_type="text/plain")
