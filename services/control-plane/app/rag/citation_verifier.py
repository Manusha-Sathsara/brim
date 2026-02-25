from typing import Any


def verify_citations(raw_output: Any, retrieved_chunks: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministic zero-LLM citation verifier: blocks non-dict shapes, fake IDs, and tiny quote bypasses."""
    if not retrieved_chunks or not isinstance(raw_output, dict):
        return {"status": "INSUFFICIENT_TELEMETRY", "answer": "Insufficient verified telemetry.", "citations": []}

    chunk_map = {str(c["id"]): c for c in retrieved_chunks}
    citations_in = raw_output.get("citations")
    if not isinstance(citations_in, list):
        return {"status": "INSUFFICIENT_TELEMETRY", "answer": "Insufficient verified telemetry.", "citations": []}

    verified: list[dict[str, Any]] = []
    for cit in citations_in:
        if not isinstance(cit, dict):
            return {"status": "INSUFFICIENT_TELEMETRY", "answer": "Insufficient verified telemetry.", "citations": []}
        cid = str(cit.get("chunk_id", ""))
        quote = str(cit.get("quote", "")).strip()
        chunk = chunk_map.get(cid)
        if chunk is None or not quote:
            return {"status": "INSUFFICIENT_TELEMETRY", "answer": "Insufficient verified telemetry.", "citations": []}
        min_len = min(12, len(chunk["content"].strip()))
        if len(quote) < min_len or quote.lower() not in chunk["content"].lower():
            return {"status": "INSUFFICIENT_TELEMETRY", "answer": "Insufficient verified telemetry.", "citations": []}
        verified.append({"chunk_id": cid, "source_ref": chunk["source_ref"], "quote": quote})

    if not verified:
        return {"status": "INSUFFICIENT_TELEMETRY", "answer": "Insufficient verified telemetry.", "citations": []}

    return {"status": "VERIFIED", "answer": str(raw_output.get("answer", "")), "citations": verified}
