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

