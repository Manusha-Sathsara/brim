import asyncio
from typing import Any


class LocalEmbedder:
    """In-container CPU ONNX embedder (`BAAI/bge-small-en-v1.5`, 384 dims)."""

    def __init__(self, model_name: str = "BAAI/bge-small-en-v1.5") -> None:
        self._model_name = model_name
        self._model: Any = None

    def _get_model(self) -> Any:
        if self._model is None:
            from fastembed import TextEmbedding

