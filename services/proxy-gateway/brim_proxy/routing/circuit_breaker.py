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

    def allow_request(self, target_id: str) -> bool:
        return self.state_of(target_id) != CircuitState.OPEN

    def record_success(self, target_id: str) -> None:
        self._failures.pop(target_id, None)
        self._opened_at.pop(target_id, None)

    def record_failure(self, target_id: str) -> None:
        cnt = self._failures.get(target_id, 0) + 1
        self._failures[target_id] = cnt
        if cnt >= self._threshold:
            self._opened_at[target_id] = time.monotonic()
