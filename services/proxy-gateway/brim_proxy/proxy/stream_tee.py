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

