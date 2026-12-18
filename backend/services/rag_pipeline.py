from typing import Any, Dict, List, Optional
from backend.prompts.rag_prompts import DOCUMIND_SYSTEM_PROMPT, build_rag_prompt
from backend.services.citation_service import verify_citations
from backend.services.llm_service import generate_answer
from backend.services.retriever import retrieve_relevant_chunks


def run_rag_query(
    query: str,
    top_k: int = 5,
    similarity_threshold: float = 0.25,
    document_ids: Optional[List[str]] = None,
    mode: str = "qa",
) -> Dict[str, Any]:
    chunks = retrieve_relevant_chunks(
        query=query,
        top_k=top_k,
        similarity_threshold=similarity_threshold,
        document_ids=document_ids,
    )
    if not chunks:
        return {
            "answer": "The uploaded documents do not provide sufficient relevant context for this query.",
            "citations": [],
            "retrieved_chunks": [],
        }

    context_block = "\n\n---\n\n".join(
        f"[Source {i + 1}] Document: {c['metadata'].get('document_name')} | Page: {c['metadata'].get('page_number')}\n{c['text']}"
        for i, c in enumerate(chunks)
    )
    prompt = build_rag_prompt(query, context_block, mode=mode)
    raw_answer = generate_answer(prompt, DOCUMIND_SYSTEM_PROMPT)
    verified = verify_citations(raw_answer, chunks)
    return {
        "answer": verified["answer"],
        "citations": verified["citations"],
        "retrieved_chunks": chunks,
    }
