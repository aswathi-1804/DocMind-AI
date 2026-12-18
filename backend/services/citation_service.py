import re
from typing import Any, Dict, List


def verify_citations(answer: str, retrieved_chunks: List[Dict[str, Any]]) -> Dict[str, Any]:
    referenced = set()
    for match in re.finditer(r"\[Source\s+(\d+)\]", answer, flags=re.IGNORECASE):
        idx = int(match.group(1))
        if 1 <= idx <= len(retrieved_chunks):
            referenced.add(idx)

    sanitized = re.sub(
        r"\[Source\s+(\d+)\]",
        lambda m: m.group(0) if 1 <= int(m.group(1)) <= len(retrieved_chunks) else "",
        answer,
        flags=re.IGNORECASE,
    ).strip()

    citations = [
        {
            "source_index": i + 1,
            "chunk_id": c.get("chunk_id"),
            "metadata": c.get("metadata", {}),
            "similarity": c.get("similarity"),
            "referenced": (i + 1) in referenced,
        }
        for i, c in enumerate(retrieved_chunks)
    ]
    return {"answer": sanitized, "citations": citations}
