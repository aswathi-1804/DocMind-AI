from backend.services.reranker import rerank_results
from evaluation.retrieval_metrics import evaluate_retrieval


def test_rerank_and_metrics():
    candidates = [
        {"chunk_id": "c1", "text": "Generic summary text", "similarity": 0.72},
        {"chunk_id": "c2", "text": "Qdrant Cloud vector database index", "similarity": 0.70},
    ]
    ranked = rerank_results("Qdrant vector database", candidates)
    assert ranked[0]["chunk_id"] == "c2"

    p, r, mrr = evaluate_retrieval(["c2", "c1"], ["c1"], k=2)
    assert p == 0.5
    assert r == 1.0
    assert mrr == 0.5
