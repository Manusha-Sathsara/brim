import codecs
import json
from collections.abc import AsyncIterator, Callable
from typing import Any

import anyio
import httpx

from brim_proxy.guardrails.pii_scrubber import rehydrate_pii


def count_tokens_safe(text: str) -> int:
    """Count tokens using tiktoken if cached locally; gracefully degrade offline."""
    if not text:
        return 0
    try:
        import tiktoken

        enc = tiktoken.get_encoding("cl100k_base")
        return max(1, len(enc.encode(text)))
    except Exception:
        return max(1, len(text) // 4)


def prepare_streaming_payload(payload: dict[str, Any]) -> dict[str, Any]:
    out = dict(payload)
    opts = dict(out.get("stream_options") or {})
    opts["include_usage"] = True
    out["stream_options"] = opts
    return out


def _process_sse_line(
    line: str,
    collected_text: list[str],
    usage_state: list[int | None],
    reverse_map: dict[str, str] | None,
) -> bytes | None:
    stripped = line.strip()
    if not stripped.startswith("data: "):
        return (line + "\n").encode("utf-8") if line else None
    if stripped == "data: [DONE]":
        return b"data: [DONE]\n\n"
    try:
        obj = json.loads(stripped[6:])
        modified = False
        for ch in obj.get("choices", []):
            delta = ch.get("delta")
            if isinstance(delta, dict) and isinstance(delta.get("content"), str):
                collected_text.append(delta["content"])
                if reverse_map:
                    delta["content"] = rehydrate_pii(delta["content"], reverse_map)
                    modified = True
        usage = obj.get("usage")
        if isinstance(usage, dict):
            if usage.get("prompt_tokens") is not None:
                usage_state[0] = int(usage["prompt_tokens"])
            if usage.get("completion_tokens") is not None:
                usage_state[1] = int(usage["completion_tokens"])
        if modified:
            return f"data: {json.dumps(obj)}\n\n".encode("utf-8")
    except json.JSONDecodeError:
        pass
    return f"{stripped}\n\n".encode("utf-8")


async def tee_sse_stream(
    upstream_resp: httpx.Response,
    prompt_tokens_est: int,
    on_complete: Callable[[int, int, str], Any],
    reverse_map: dict[str, str] | None = None,
) -> AsyncIterator[bytes]:
    """Forward SSE chunks immediately; shield cleanup/reconcile on client disconnect."""
    usage_state: list[int | None] = [prompt_tokens_est, None]
    collected_text: list[str] = []
    decoder = codecs.getincrementaldecoder("utf-8")("ignore")
    buffer = ""
    try:
        async for raw_chunk in upstream_resp.aiter_bytes():
            if not reverse_map:
                yield raw_chunk
            buffer += decoder.decode(raw_chunk, final=False)
            while "\n" in buffer:
                line, buffer = buffer.split("\n", 1)
                out_bytes = _process_sse_line(line, collected_text, usage_state, reverse_map)
                if reverse_map and out_bytes is not None:
                    yield out_bytes
        buffer += decoder.decode(b"", final=True)
        if buffer.strip():
            out_bytes = _process_sse_line(buffer, collected_text, usage_state, reverse_map)
            if reverse_map and out_bytes is not None:
                yield out_bytes
    finally:
        with anyio.CancelScope(shield=True):
            await upstream_resp.aclose()
            full_text = "".join(collected_text)
            final_in = int(usage_state[0] if usage_state[0] is not None else prompt_tokens_est)
            final_out = int(usage_state[1] if usage_state[1] is not None else count_tokens_safe(full_text))
            res = on_complete(final_in, final_out, full_text)
            if hasattr(res, "__await__"):
                await res
