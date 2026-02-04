from typing import Any

import httpx


class BrimClient:
    """Thin fail-open HTTP wrapper: falls back directly upstream only on Brim outage/5xx, never on 429/401 policy blocks."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        fallback_base_url: str | None = None,
        fallback_api_key: str | None = None,
        fail_open: bool = True,
        connect_timeout_ms: int = 800,
        http_client: httpx.AsyncClient | None = None,
        fallback_http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._fallback_base_url = fallback_base_url.rstrip("/") if fallback_base_url else None
        self._fallback_api_key = fallback_api_key
        self._fail_open = fail_open
        timeout = httpx.Timeout(30.0, connect=connect_timeout_ms / 1000.0)
        self._owns_client = http_client is None
        self._owns_fb_client = fallback_http_client is None
        self._client = http_client or httpx.AsyncClient(timeout=timeout)
        self._fallback_client = fallback_http_client or httpx.AsyncClient(timeout=30.0)

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()
        if self._owns_fb_client:
            await self._fallback_client.aclose()

    async def __aenter__(self) -> "BrimClient":
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()

    async def chat_completions(
        self,
        payload: dict[str, Any],
        extra_headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        headers = {"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/json", **(extra_headers or {})}
        try:
            resp = await self._client.post(f"{self._base_url}/chat/completions", json=payload, headers=headers)
            if resp.status_code < 500 or not self._fail_open or not self._fallback_base_url:
                return resp
        except (httpx.TransportError, httpx.TimeoutException):
            if not self._fail_open or not self._fallback_base_url:
                raise

        fb_headers = {
            "Authorization": f"Bearer {self._fallback_api_key or ''}",
            "Content-Type": "application/json",
        }
        fb_resp = await self._fallback_client.post(f"{self._fallback_base_url}/chat/completions", json=payload, headers=fb_headers)
        fb_resp.headers["X-Brim-Fail-Open"] = "DIRECT_FALLBACK"
        return fb_resp
