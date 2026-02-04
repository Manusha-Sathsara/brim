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

    def unwrap(
        self,
        tenant_id: UUID,
        key_id: UUID,
        version: int,
        wrapped_dek: bytes,
        ciphertext: bytes,
        nonce: bytes,
    ) -> str:
        cache_key = f"{tenant_id}:{key_id}:{version}"
        now = time.monotonic()
        if cache_key in self._cache:
            exp, secret = self._cache[cache_key]
            if exp > now:
                self._cache.move_to_end(cache_key)
                return secret
            del self._cache[cache_key]

        dek = self._priv.decrypt(
            wrapped_dek,
            padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
        )
        plaintext = AESGCM(dek).decrypt(nonce, ciphertext, cache_key.encode()).decode()
        self._cache[cache_key] = (now + self._ttl_s, plaintext)
        if len(self._cache) > self._max_items:
            self._cache.popitem(last=False)
        return plaintext
