from typing import Any, Dict, List, Optional
from backend.services.embeddings import embed_texts
from backend.services.reranker import rerank_results
from backend.services.vector_store import VectorStoreService


def retrieve_relevant_chunks(
    query: str,
    top_k: int = 5,
    similarity_threshold: float = 0.25,
    document_ids: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    query_vec = embed_texts([query])[0]
    store = VectorStoreService()
    raw = store.query(query_vec, top_k=top_k * 2, document_ids=document_ids)
    filtered = [r for r in raw if r.get("similarity", 0.0) >= similarity_threshold]
    return rerank_results(query, filtered)[:top_k]
