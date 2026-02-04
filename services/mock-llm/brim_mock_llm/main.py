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

        if payload.get("stream"):
            include_usage = (payload.get("stream_options") or {}).get("include_usage", False)

            async def _sse():
                words = reply.split(" ")
                for i, w in enumerate(words):
                    token = w if i == 0 else f" {w}"
                    chunk = {
                        "id": "chatcmpl-mock",
                        "object": "chat.completion.chunk",
                        "model": model,
                        "choices": [{"index": 0, "delta": {"content": token}, "finish_reason": None}],
                    }
                    yield f"data: {json.dumps(chunk)}\n\n"
                end_chunk: dict[str, Any] = {
                    "id": "chatcmpl-mock",
                    "object": "chat.completion.chunk",
                    "model": model,
                    "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                }
                if include_usage:
                    end_chunk["usage"] = {
                        "prompt_tokens": prompt_tokens,
                        "completion_tokens": completion_tokens,
                        "total_tokens": prompt_tokens + completion_tokens,
                    }
                yield f"data: {json.dumps(end_chunk)}\n\n"
                yield "data: [DONE]\n\n"

            return StreamingResponse(_sse(), media_type="text/event-stream")

        return {
            "id": "chatcmpl-mock",
            "object": "chat.completion",
            "model": model,
            "choices": [{"index": 0, "message": {"role": "assistant", "content": reply}, "finish_reason": "stop"}],
            "usage": {
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": prompt_tokens + completion_tokens,
            },
        }

    @app.post("/v1/embeddings")
    async def embeddings(request: Request, authorization: str | None = Header(default=None)) -> Any:
        app.state.last_seen_auth = authorization or ""
        payload = await request.json()
        app.state.last_payload = payload
        if app.state.fault_status is not None:
            return JSONResponse(status_code=app.state.fault_status, content={"error": {"message": "Injected fault"}})
        return {
            "object": "list",
            "data": [{"object": "embedding", "index": 0, "embedding": [0.1] * 8}],
            "model": payload.get("model", "text-embedding-3-small"),
            "usage": {"prompt_tokens": 5, "total_tokens": 5},
        }

    return app


app = create_mock_llm_app()
