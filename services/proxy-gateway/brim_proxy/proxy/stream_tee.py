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

