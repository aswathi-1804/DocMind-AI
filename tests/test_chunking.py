from backend.models.domain import ExtractedPage
from backend.services.chunking import chunk_pages


def test_all_three_chunking_strategies():
    pages = [
        ExtractedPage(
            page_number=1,
            section_title="Architecture",
            text="Paragraph one explains ingestion.\n\nParagraph two explains embeddings.\n\nParagraph three explains retrieval.",
        )
    ]
    for strategy in ("fixed", "paragraph", "recursive"):
        chunks = chunk_pages("doc_1", "arch.txt", pages, strategy=strategy, chunk_size=60, chunk_overlap=10, min_chunk_size=15)
        assert len(chunks) >= 1
        assert all(c.document_id == "doc_1" and c.page_number == 1 for c in chunks)
