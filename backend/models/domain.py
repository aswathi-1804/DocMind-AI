from dataclasses import dataclass, field
from typing import Any, Dict, Optional


@dataclass
class ExtractedPage:
    page_number: int
    text: str
    section_title: Optional[str] = None


@dataclass
class DocumentChunk:
    chunk_id: str
    document_id: str
    document_name: str
    chunk_index: int
    page_number: int
    text: str
    strategy: str
    section_title: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)
