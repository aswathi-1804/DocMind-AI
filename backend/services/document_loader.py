import hashlib
from pathlib import Path
from typing import List, Tuple
import fitz
from docx import Document as DocxDocument
from backend.models.domain import ExtractedPage

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_extension(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported file format: {ext}. Allowed: PDF, DOCX, TXT.")
    return ext


def extract_pdf(data: bytes) -> Tuple[List[ExtractedPage], bool]:
    pages: List[ExtractedPage] = []
    with fitz.open(stream=data, filetype="pdf") as doc:
        for i, page in enumerate(doc):
            text = (page.get_text("text") or "").strip()
            first_line = next((ln.strip() for ln in text.splitlines() if ln.strip()), None)
            pages.append(
                ExtractedPage(
                    page_number=i + 1,
                    text=text,
                    section_title=first_line if first_line and len(first_line) <= 90 else None,
                )
            )
    is_empty = not any(p.text for p in pages)
    return pages, is_empty


def extract_docx(data: bytes) -> Tuple[List[ExtractedPage], bool]:
    from io import BytesIO

    doc = DocxDocument(BytesIO(data))
    paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
    if not paragraphs:
        return [], True

    pages: List[ExtractedPage] = []
    buf = ""
    page_num = 1
    for para in paragraphs:
        if len(buf) + len(para) > 2400 and buf:
            pages.append(ExtractedPage(page_number=page_num, text=buf.strip()))
            page_num += 1
            buf = para
        else:
            buf = f"{buf}\n\n{para}".strip() if buf else para
    if buf:
        pages.append(ExtractedPage(page_number=page_num, text=buf.strip()))
    return pages, False


def extract_txt(data: bytes) -> Tuple[List[ExtractedPage], bool]:
    raw = data.decode("utf-8", errors="replace").lstrip("\ufeff").strip()
    if not raw:
        return [], True
    parts = [p.strip() for p in raw.split("\f") if p.strip()] or [raw]
    pages = [ExtractedPage(page_number=i + 1, text=part) for i, part in enumerate(parts)]
    return pages, False
