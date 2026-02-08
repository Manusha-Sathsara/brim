from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import json
from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID

import redis.asyncio as aioredis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from brim_proxy.cache.embedder import LocalEmbedder
from brim_shared.db import tenant_scoped_session


@dataclass(frozen=True)
class CacheLookupResult:
    cache_status: str  # HIT_EXACT | HIT_SEMANTIC
    response_payload: dict[str, Any]
    tokens_saved: int


def _sha256_json(val: Any) -> str:
    return hashlib.sha256(json.dumps(val, sort_keys=True).encode()).hexdigest()


def extract_cache_scope(payload: dict[str, Any], model: str) -> dict[str, Any]:
    messages = payload.get("messages", [])
    sys_parts = [str(m.get("content", "")) for m in messages if isinstance(m, dict) and m.get("role") == "system"]
    non_sys = [m for m in messages if isinstance(m, dict) and m.get("role") != "system"]
    is_single_turn = len(non_sys) == 1 and non_sys[0].get("role") == "user"
    prompt_text = str(non_sys[0].get("content", "")) if is_single_turn else json.dumps(non_sys, sort_keys=True)
    raw_temp = payload.get("temperature")
    raw_top_p = payload.get("top_p")
    return {
        "model": model,
        "sys_sha": hashlib.sha256("\n".join(sys_parts).encode()).hexdigest(),
        "temperature": 1.0 if raw_temp is None else float(raw_temp),
        "top_p": 1.0 if raw_top_p is None else float(raw_top_p),
        "tools_sha": _sha256_json(payload.get("tools") or []),
        "resp_fmt_sha": _sha256_json(payload.get("response_format") or {}),
        "is_single_turn": is_single_turn,
        "prompt_text": prompt_text,
        "prompt_exact_sha": hashlib.sha256(prompt_text.encode()).hexdigest(),
    }


async def stream_cached_sse(response_payload: dict[str, Any]) -> AsyncIterator[bytes]:
    """Synthetically stream a cached JSON chat completion as standard OpenAI SSE chunks."""
    model = response_payload.get("model", "cached")
    choices = response_payload.get("choices") or []
    content = ""
    if choices and isinstance(choices[0], dict):
        content = str((choices[0].get("message") or {}).get("content") or "")

    for i, word in enumerate(content.split(" ")):
        tok = word if i == 0 else f" {word}"
        chunk = {
            "id": response_payload.get("id", "chatcmpl-cache"),
            "object": "chat.completion.chunk",
            "model": model,
            "choices": [{"index": 0, "delta": {"content": tok}, "finish_reason": None}],
        }
        yield f"data: {json.dumps(chunk)}\n\n".encode("utf-8")

    done_chunk = {
        "id": response_payload.get("id", "chatcmpl-cache"),
        "object": "chat.completion.chunk",
        "model": model,
        "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
        "usage": response_payload.get("usage", {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}),
    }
    yield f"data: {json.dumps(done_chunk)}\n\n".encode("utf-8")
    yield b"data: [DONE]\n\n"


class SemanticCacheManager:
    """Two-tier cache: Tier 1 Redis exact match + Tier 2 partitioned pgvector ONNX similarity."""

    def __init__(
        self,
        redis_client: aioredis.Redis,
        db_session_factory: async_sessionmaker[AsyncSession],
        embedder: LocalEmbedder,
    ) -> None:
        self._r = redis_client
        self._sm = db_session_factory
        self._embedder = embedder

    @staticmethod
    def _exact_key(tenant_id: UUID, vk_id: UUID, scope: dict[str, Any]) -> str:
        return (
            f"brm:exact:{tenant_id}:{vk_id}:{scope['model']}:{scope['sys_sha']}:"
            f"{scope['temperature']}:{scope['top_p']}:{scope['tools_sha']}:"
            f"{scope['resp_fmt_sha']}:{int(scope['is_single_turn'])}:{scope['prompt_exact_sha']}"
        )

    async def lookup(
        self,
        tenant_id: UUID,
        vk_id: UUID,
        payload: dict[str, Any],
        model: str,
        similarity_threshold: float = 0.92,
    ) -> tuple[CacheLookupResult | None, dict[str, Any], list[float] | None]:
        scope = extract_cache_scope(payload, model)
