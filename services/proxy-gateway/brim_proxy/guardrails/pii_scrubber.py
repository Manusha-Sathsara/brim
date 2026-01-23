import hashlib
import hmac
import re
from typing import Any

_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("SECRET", re.compile(r"\b(?:sk-[A-Za-z0-9_-]{10,}|AKIA[0-9A-Z]{16})\b")),
    ("CARD", re.compile(r"\b(?:\d[ -]*?){13,19}\b")),
]


def scrub_pii_deterministic(text: str, tenant_day_salt: bytes) -> tuple[str, dict[str, str]]:
    """Replace PII/secrets deterministically so semantic/provider prompt caching remains intact."""
    reverse_map: dict[str, str] = {}
    out = text
    for kind, pattern in _PATTERNS:
        def _repl(match: re.Match[str], _kind: str = kind) -> str:
            val = match.group(0)
            tag = hmac.new(tenant_day_salt, val.encode(), hashlib.sha256).hexdigest()[:6]
            token = f"[{_kind}_{tag}]"
            reverse_map[token] = val
            return token

        out = pattern.sub(_repl, out)
    return out, reverse_map


def scrub_value_recursive(val: Any, tenant_day_salt: bytes, reverse_map: dict[str, str]) -> Any:
    """Recursively scrub strings inside multimodal lists, dicts, and tool_calls arguments."""
    if isinstance(val, str):
        cleaned, rmap = scrub_pii_deterministic(val, tenant_day_salt)
        reverse_map.update(rmap)
        return cleaned
    if isinstance(val, list):
        return [scrub_value_recursive(item, tenant_day_salt, reverse_map) for item in val]
    if isinstance(val, dict):
        return {k: scrub_value_recursive(v, tenant_day_salt, reverse_map) for k, v in val.items()}
    return val


def rehydrate_pii(text: str, reverse_map: dict[str, str]) -> str:
    """Restore scrubbed placeholders strictly in RAM on the response back to the caller."""
    out = text
    for token, original in reverse_map.items():
        out = out.replace(token, original)
    return out
