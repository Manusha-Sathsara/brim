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

            self._model = TextEmbedding(model_name=self._model_name)
        return self._model

    def embed_sync(self, text: str) -> list[float]:
        vec = next(self._get_model().embed([text]))
        return [float(x) for x in vec]

    async def embed(self, text: str) -> list[float]:
        return await asyncio.to_thread(self.embed_sync, text)
