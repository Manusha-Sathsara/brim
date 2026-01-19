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
            return JSONResponse(status_code=app.state.fault_status, content={"error": {"message": "Injected fault"}})

        user_text = ""
        for msg in reversed(payload.get("messages") or []):
            if isinstance(msg, dict) and msg.get("role") == "user":
                user_text = str(msg.get("content", ""))
                break

        reply = f"Mock reply: {user_text}"
        model = payload.get("model", "mock-gpt-4o")
        prompt_tokens = max(4, len(user_text) // 4 + 4)
        completion_tokens = max(4, len(reply) // 4 + 2)

