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

