import time
from collections import OrderedDict
from uuid import UUID

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


class RamKeyUnwrapper:
    """Unwraps DEKs solely inside proxy-gateway RAM with bounded 15s LRU cache."""

    def __init__(self, kek_priv_pem: bytes, ttl_s: float = 15.0, max_items: int = 256) -> None:
        self._priv = serialization.load_pem_private_key(kek_priv_pem, password=None)
        if not isinstance(self._priv, rsa.RSAPrivateKey):
            raise ValueError("KEK private key must be RSA")
        self._ttl_s = ttl_s
        self._max_items = max_items
        self._cache: OrderedDict[str, tuple[float, str]] = OrderedDict()

