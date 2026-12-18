import hashlib
from typing import List
from backend.models.domain import DocumentChunk, ExtractedPage


def _split_fixed(text: str, chunk_size: int, overlap: int) -> List[str]:
    step = max(1, chunk_size - min(overlap, chunk_size // 2))
    out: List[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + chunk_size)
        part = text[start:end].strip()
        if part:
            out.append(part)
        if end >= len(text):
            break
        start += step
    return out


def _split_paragraph(text: str, chunk_size: int, overlap: int) -> List[str]:
    paras = [p.strip() for p in text.split("\n\n") if p.strip()]
    out: List[str] = []
    buf = ""
    for para in paras:
        if len(para) > chunk_size:
            if buf:
                out.append(buf)
                buf = ""
            out.extend(_split_fixed(para, chunk_size, overlap))
        elif not buf:
            buf = para
        elif len(buf) + 2 + len(para) <= chunk_size:
            buf = f"{buf}\n\n{para}"
        else:
            out.append(buf)
            tail = buf[-overlap:].strip() if overlap > 0 else ""
            buf = f"{tail}\n\n{para}" if tail and len(tail) + 2 + len(para) <= chunk_size else para
    if buf:
        out.append(buf)
    return out


def _split_recursive(text: str, chunk_size: int, overlap: int) -> List[str]:
    seps = ["\n\n", "\n", ". ", " ", ""]

    def recurse(segment: str, idx: int) -> List[str]:
        if len(segment) <= chunk_size:
            return [segment]
        if idx >= len(seps):
            return _split_fixed(segment, chunk_size, overlap)
        sep = seps[idx]
        parts = list(segment) if sep == "" else segment.split(sep)
        if len(parts) <= 1:
            return recurse(segment, idx + 1)
        merged: List[str] = []
        cur = ""
        for p in parts:
            cand = f"{cur}{sep}{p}" if cur else p
            if len(p) > chunk_size:
                if cur.strip():
                    merged.append(cur.strip())
                    cur = ""
                merged.extend(recurse(p, idx + 1))
            elif len(cand) <= chunk_size:
                cur = cand
            else:
                if cur.strip():
                    merged.append(cur.strip())
                cur = p
        if cur.strip():
            merged.append(cur.strip())
        return merged

    return recurse(text, 0)


def chunk_pages(
    document_id: str,
    document_name: str,
    pages: List[ExtractedPage],
    strategy: str = "recursive",
    chunk_size: int = 800,
    chunk_overlap: int = 120,
    min_chunk_size: int = 100,
) -> List[DocumentChunk]:
    chunks: List[DocumentChunk] = []
    idx = 0
    for page in pages:
        if not page.text.strip():
            continue
        if strategy == "fixed":
            parts = _split_fixed(page.text, chunk_size, chunk_overlap)
        elif strategy == "paragraph":
            parts = _split_paragraph(page.text, chunk_size, chunk_overlap)
        else:
            parts = _split_recursive(page.text, chunk_size, chunk_overlap)

        merged: List[str] = []
        for p in parts:
            if merged and len(p) < min_chunk_size and len(merged[-1]) + len(p) + 1 <= int(chunk_size * 1.4):
                merged[-1] = f"{merged[-1]}\n{p}"
            else:
                merged.append(p)

        for seg in merged:
            digest = hashlib.sha1(f"{document_id}:{idx}:{seg[:40]}".encode()).hexdigest()[:6]
            chunks.append(
                DocumentChunk(
                    chunk_id=f"{document_id}_c{idx:04d}_{digest}",
                    document_id=document_id,
                    document_name=document_name,
                    chunk_index=idx,
                    page_number=page.page_number,
                    text=seg,
                    strategy=strategy,
                    section_title=page.section_title,
                    metadata={
                        "document_id": document_id,
                        "document_name": document_name,
                        "page_number": page.page_number,
                        "strategy": strategy,
                    },
                )
            )
            idx += 1
    return chunks
