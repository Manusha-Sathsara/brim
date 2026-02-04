import httpx
import pytest

from brim_client import BrimClient
from brim_mock_llm.main import create_mock_llm_app


@pytest.mark.asyncio
async def test_fail_open_falls_back_on_gateway_unreachable_but_never_on_429() -> None:
    mock_app = create_mock_llm_app()

    async def _dead_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("Brim unreachable")

    dead_client = httpx.AsyncClient(transport=httpx.MockTransport(_dead_handler))
    direct_client = httpx.AsyncClient(transport=httpx.ASGITransport(app=mock_app))

    sdk = BrimClient(
        base_url="http://brim-dead/v1",
        api_key="brm_vk_demo",
        fallback_base_url="http://mock-llm/v1",
        fallback_api_key="sk-direct-fallback",
        fail_open=True,
        connect_timeout_ms=800,
        http_client=dead_client,
        fallback_http_client=direct_client,
    )
    resp = await sdk.chat_completions({"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "Hi"}]})
    assert resp.status_code == 200
    assert resp.headers.get("X-Brim-Fail-Open") == "DIRECT_FALLBACK"
    assert mock_app.state.last_seen_auth == "Bearer sk-direct-fallback"

    # Intentional 429 LOOP_DETECTED from Brim MUST NOT bypass policy via fail-open!
    async def _loop_429(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"code": "LOOP_DETECTED"})

    policy_sdk = BrimClient(
        base_url="http://brim-live/v1",
        api_key="brm_vk_demo",
        fallback_base_url="http://mock-llm/v1",
        fallback_api_key="sk-direct-fallback",
        fail_open=True,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(_loop_429)),
        fallback_http_client=direct_client,
    )
    blocked = await policy_sdk.chat_completions({"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "Loop"}]})
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "LOOP_DETECTED"


@pytest.mark.asyncio
async def test_fail_open_on_5xx_and_respects_fail_open_false() -> None:
    mock_app = create_mock_llm_app()
    direct_client = httpx.AsyncClient(transport=httpx.ASGITransport(app=mock_app))

    async def _err_503(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "down"})

    sdk_5xx = BrimClient(
        base_url="http://brim-503/v1",
        api_key="brm_vk_demo",
        fallback_base_url="http://mock-llm/v1",
        fallback_api_key="sk-fb",
        fail_open=True,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(_err_503)),
        fallback_http_client=direct_client,
    )
    resp = await sdk_5xx.chat_completions({"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "5xx"}]})
    assert resp.status_code == 200
    assert resp.headers.get("X-Brim-Fail-Open") == "DIRECT_FALLBACK"

    async def _proto_err(_request: httpx.Request) -> httpx.Response:
        raise httpx.RemoteProtocolError("Reset")

    sdk_closed = BrimClient(
        base_url="http://brim-err/v1",
        api_key="brm_vk_demo",
        fallback_base_url="http://mock-llm/v1",
        fallback_api_key="sk-fb",
        fail_open=False,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(_proto_err)),
        fallback_http_client=direct_client,
    )
    with pytest.raises(httpx.RemoteProtocolError):
        await sdk_closed.chat_completions({"model": "mock-gpt-4o", "messages": [{"role": "user", "content": "fail"}]})
