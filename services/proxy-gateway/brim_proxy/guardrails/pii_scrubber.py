import hashlib
import hmac
import re
from typing import Any

_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("SECRET", re.compile(r"\b(?:sk-[A-Za-z0-9_-]{10,}|AKIA[0-9A-Z]{16})\b")),
    ("CARD", re.compile(r"\b(?:\d[ -]*?){13,19}\b")),
]


