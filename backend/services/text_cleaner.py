import re
from typing import List
from backend.models.domain import ExtractedPage


def clean_text(text: str) -> str:
    text = text.replace("\x00", "")
    text = re.sub(r"[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[^\S\n]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"([a-z])-\n([a-z])", r"\1\2", text)
    return text.strip()


def clean_pages(pages: List[ExtractedPage]) -> List[ExtractedPage]:
    return [
        ExtractedPage(
            page_number=p.page_number,
            text=clean_text(p.text),
            section_title=p.section_title,
        )
        for p in pages
        if clean_text(p.text)
    ]
