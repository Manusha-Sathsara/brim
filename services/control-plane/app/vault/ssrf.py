import asyncio
import ipaddress
import socket
from urllib.parse import urlparse

from brim_shared.errors import ProblemDetailError

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "mock-llm", "ollama"}


def _is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return not ip.is_global


async def validate_custom_base_url(url: str, allow_local: bool = False) -> str:
    """Fail-closed SSRF guard: enforces HTTPS, blocks userinfo/backslash tricks and non-global IPs."""
    raw = url.strip()
    if "\\" in raw:
        raise ProblemDetailError(422, "SSRF_FORBIDDEN", "Invalid custom URL", "Backslashes are forbidden.")

    parsed = urlparse(raw)
    if parsed.username or parsed.password:
        raise ProblemDetailError(422, "SSRF_FORBIDDEN", "Invalid custom URL", "Embedded credentials forbidden.")

    host = (parsed.hostname or "").lower()
    if not host:
        raise ProblemDetailError(422, "SSRF_FORBIDDEN", "Invalid custom URL", "Missing hostname.")

    if allow_local and host in _LOCAL_HOSTS and parsed.scheme in {"http", "https"}:
        return raw.rstrip("/")

    if parsed.scheme != "https":
        raise ProblemDetailError(422, "SSRF_FORBIDDEN", "TLS required", "Custom upstream URLs must use HTTPS.")

    try:
        if _is_blocked_ip(host):
            raise ProblemDetailError(422, "SSRF_FORBIDDEN", "Blocked IP target", "Non-global IP address rejected.")
        return raw.rstrip("/")
    except ValueError:
        pass

    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ProblemDetailError(422, "SSRF_FORBIDDEN", "DNS resolution failed", "Hostname could not be resolved.") from exc

    for info in infos:
        if _is_blocked_ip(info[4][0]):
            raise ProblemDetailError(422, "SSRF_FORBIDDEN", "Blocked DNS target", "Host resolves to non-global IP.")

    return raw.rstrip("/")
