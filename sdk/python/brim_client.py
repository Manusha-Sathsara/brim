from typing import Any

import httpx


class BrimClient:
    """Thin fail-open HTTP wrapper: falls back directly upstream only on Brim outage/5xx, never on 429/401 policy blocks."""

