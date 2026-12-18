from backend.services.citation_service import verify_citations


def test_citation_verification_strips_hallucinated_markers():
    chunks = [{"chunk_id": "c1", "metadata": {"document_name": "a.pdf", "page_number": 1}, "similarity": 0.88}]
    verified = verify_citations("Claim one [Source 1]. Invalid claim [Source 5].", chunks)
    assert "[Source 1]" in verified["answer"]
    assert "[Source 5]" not in verified["answer"]
    assert verified["citations"][0]["referenced"] is True
