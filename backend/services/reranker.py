from typing import Any, Dict, List


def rerank_results(query: str, results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    terms = {w.lower() for w in query.split() if len(w) > 2}
    for item in results:
        text_lower = item.get("text", "").lower()
        hits = sum(1 for t in terms if t in text_lower)
        lex_score = hits / len(terms) if terms else 0.0
        item["combined_score"] = round(item.get("similarity", 0.0) * 0.82 + lex_score * 0.18, 4)
    return sorted(results, key=lambda r: r.get("combined_score", 0.0), reverse=True)
