from typing import List, Optional, Tuple


def precision_at_k(retrieved: List[str], relevant: List[str], k: int) -> Optional[float]:
    if not relevant:
        return None
    top = retrieved[:k]
    if not top:
        return 0.0
    hits = sum(1 for item in top if item in set(relevant))
    return round(hits / len(top), 4)


def recall_at_k(retrieved: List[str], relevant: List[str], k: int) -> Optional[float]:
    if not relevant:
        return None
    rel_set = set(relevant)
    top = set(retrieved[:k])
    return round(len(top & rel_set) / len(rel_set), 4)


def mean_reciprocal_rank(retrieved: List[str], relevant: List[str]) -> Optional[float]:
    if not relevant:
        return None
    rel_set = set(relevant)
    for idx, item in enumerate(retrieved, start=1):
        if item in rel_set:
            return round(1.0 / idx, 4)
    return 0.0


def evaluate_retrieval(
    retrieved: List[str], relevant: List[str], k: int
) -> Tuple[Optional[float], Optional[float], Optional[float]]:
    return (
        precision_at_k(retrieved, relevant, k),
        recall_at_k(retrieved, relevant, k),
        mean_reciprocal_rank(retrieved, relevant),
    )
