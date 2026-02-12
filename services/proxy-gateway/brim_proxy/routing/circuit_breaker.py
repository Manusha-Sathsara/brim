from enum import Enum
import time


class CircuitState(str, Enum):
    CLOSED = "CLOSED"
    OPEN = "OPEN"
    HALF_OPEN = "HALF_OPEN"


class CircuitBreakerRegistry:
    """Per-vault-key circuit breaker (`CLOSED -> OPEN -> HALF_OPEN`)."""

    def __init__(self, failure_threshold: int = 3, cooldown_s: float = 30.0) -> None:
        self._threshold = failure_threshold
        self._cooldown_s = cooldown_s
        self._failures: dict[str, int] = {}
        self._opened_at: dict[str, float] = {}

    def state_of(self, target_id: str) -> CircuitState:
        opened = self._opened_at.get(target_id)
        if opened is None:
            return CircuitState.CLOSED
        if (time.monotonic() - opened) >= self._cooldown_s:
            return CircuitState.HALF_OPEN
        return CircuitState.OPEN

