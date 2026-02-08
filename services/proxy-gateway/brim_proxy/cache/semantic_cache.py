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
        ekey = self._exact_key(tenant_id, vk_id, scope)

        raw = await self._r.get(ekey)
        if raw:
            cached = json.loads(raw)
            return CacheLookupResult("HIT_EXACT", cached["payload"], int(cached.get("tokens_saved", 0))), scope, None

        if not scope["is_single_turn"]:
            return None, scope, None

        vec = await self._embedder.embed(scope["prompt_text"])
        vec_literal = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"

        async with tenant_scoped_session(self._sm, tenant_id) as session:
            cnt_row = (
                await session.execute(
                    text(
                        "SELECT COUNT(*) FROM semantic_cache_entries "
                        "WHERE tenant_id = :tid AND virtual_key_id = :vkid AND model = :model AND expires_at > NOW()"
                    ),
                    {"tid": str(tenant_id), "vkid": str(vk_id), "model": model},
                )
            ).scalar_one()
            if int(cnt_row) >= 2000:
                await session.execute(text("SET LOCAL hnsw.iterative_scan = 'relaxed_order'"))
                await session.execute(text("SET LOCAL hnsw.max_scan_tuples = 50000"))

            row = (
                await session.execute(
                    text(
                        "SELECT response_payload, tokens_saved, 1 - (embedding <=> CAST(:vec AS vector)) AS sim "
                        "FROM semantic_cache_entries "
                        "WHERE tenant_id = :tid AND virtual_key_id = :vkid AND model = :model "
                        "  AND system_prompt_sha256 = :sys_sha AND temperature = :temp AND top_p = :top_p "
                        "  AND tools_sha256 = :tools_sha AND response_format_sha256 = :resp_fmt_sha "
                        "  AND is_single_turn = TRUE AND expires_at > NOW() "
                        "ORDER BY embedding <=> CAST(:vec AS vector) ASC LIMIT 1"
                    ),
                    {
                        "vec": vec_literal,
                        "tid": str(tenant_id),
                        "vkid": str(vk_id),
                        "model": model,
                        "sys_sha": scope["sys_sha"],
                        "temp": scope["temperature"],
                        "top_p": scope["top_p"],
                        "tools_sha": scope["tools_sha"],
                        "resp_fmt_sha": scope["resp_fmt_sha"],
                    },
                )
            ).first()
            if row and float(row[2]) >= similarity_threshold:
                return CacheLookupResult("HIT_SEMANTIC", row[0], int(row[1])), scope, vec

        return None, scope, vec

    async def store(
        self,
        tenant_id: UUID,
        vk_id: UUID,
        scope: dict[str, Any],
        vec: list[float] | None,
        response_payload: dict[str, Any],
        tokens_saved: int,
        ttl_seconds: int = 86400,
    ) -> None:
        ekey = self._exact_key(tenant_id, vk_id, scope)
        await self._r.set(ekey, json.dumps({"payload": response_payload, "tokens_saved": tokens_saved}), ex=ttl_seconds)

        if not scope["is_single_turn"] or vec is None:
            return
        vec_literal = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"
        exp = datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
        async with tenant_scoped_session(self._sm, tenant_id) as session:
            await session.execute(
                text(
                    "INSERT INTO semantic_cache_entries ("
                    "  tenant_id, virtual_key_id, model, system_prompt_sha256, temperature, top_p,"
                    "  tools_sha256, response_format_sha256, is_single_turn, prompt_exact_sha256,"
                    "  embedding, response_payload, tokens_saved, expires_at"
                    ") VALUES ("
                    "  :tid, :vkid, :model, :sys_sha, :temp, :top_p, :tools_sha, :resp_fmt_sha,"
                    "  TRUE, :exact_sha, CAST(:vec AS vector), CAST(:resp AS jsonb), :tok_saved, :exp"
                    ")"
                ),
                {
                    "tid": str(tenant_id),
                    "vkid": str(vk_id),
                    "model": scope["model"],
                    "sys_sha": scope["sys_sha"],
                    "temp": scope["temperature"],
                    "top_p": scope["top_p"],
                    "tools_sha": scope["tools_sha"],
                    "resp_fmt_sha": scope["resp_fmt_sha"],
                    "exact_sha": scope["prompt_exact_sha"],
                    "vec": vec_literal,
                    "resp": json.dumps(response_payload),
                    "tok_saved": tokens_saved,
                    "exp": exp,
                },
            )
