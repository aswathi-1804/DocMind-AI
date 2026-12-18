from backend.services.document_loader import compute_sha256, extract_txt, validate_extension
import pytest


def test_validate_extension():
    assert validate_extension("report.PDF") == ".pdf"
    assert validate_extension("notes.docx") == ".docx"
    assert validate_extension("readme.txt") == ".txt"
    with pytest.raises(ValueError):
        validate_extension("malware.exe")


def test_extract_txt_and_empty_detection():
    pages, is_empty = extract_txt(b"   \n\t ")
    assert is_empty is True
    assert pages == []

    pages, is_empty = extract_txt(b"Page 1 content\fPage 2 content")
    assert is_empty is False
    assert len(pages) == 2
    assert pages[1].page_number == 2


def test_sha256_dedup():
    assert compute_sha256(b"hello") == compute_sha256(b"hello")
    assert compute_sha256(b"hello") != compute_sha256(b"world")
