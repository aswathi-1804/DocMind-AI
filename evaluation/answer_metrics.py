from typing import Dict


def token_overlap_relevance(answer: str, reference: str) -> float:
    ans_tokens = {t.lower() for t in answer.split() if len(t) > 2}
    ref_tokens = {t.lower() for t in reference.split() if len(t) > 2}
    if not ref_tokens:
        return 0.0
    return round(len(ans_tokens & ref_tokens) / len(ref_tokens), 4)


def context_grounding_ratio(answer: str, context: str) -> Dict[str, float]:
    ans_tokens = [t.lower().strip(".,;:!?") for t in answer.split() if len(t) > 3]
    ctx_set = {t.lower().strip(".,;:!?") for t in context.split() if len(t) > 3}
    if not ans_tokens:
        return {"grounding_overlap": 0.0, "unsupported_ratio": 1.0}
    supported = sum(1 for t in ans_tokens if t in ctx_set)
    ratio = round(supported / len(ans_tokens), 4)
    return {"grounding_overlap": ratio, "unsupported_ratio": round(1.0 - ratio, 4)}
