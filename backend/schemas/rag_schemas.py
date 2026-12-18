from typing import List, Optional
from pydantic import BaseModel, Field


class ProcessRequest(BaseModel):
    strategy: str = Field(default="recursive", pattern="^(fixed|paragraph|recursive)$")
    chunk_size: int = Field(default=800, ge=150, le=4000)
    chunk_overlap: int = Field(default=120, ge=0, le=1000)
    min_chunk_size: int = Field(default=100, ge=20, le=1000)


class SearchRequest(BaseModel):
    query: str = Field(min_length=1)
    top_k: int = Field(default=5, ge=1, le=25)
    similarity_threshold: float = Field(default=0.25, ge=0.0, le=0.99)
    document_ids: Optional[List[str]] = None


class ChatRequest(BaseModel):
    query: str = Field(min_length=1)
    conversation_id: Optional[str] = None
    document_ids: Optional[List[str]] = None
    top_k: int = Field(default=5, ge=1, le=25)
    similarity_threshold: float = Field(default=0.25, ge=0.0, le=0.99)
    mode: str = Field(default="qa")


class EmbedRequest(BaseModel):
    texts: List[str] = Field(min_length=1)
    model: str = "gemini-embedding-2"


class EvaluationRequest(BaseModel):
    name: str = "Baseline Evaluation"
    top_k: int = Field(default=5, ge=1, le=25)
    similarity_threshold: float = Field(default=0.25, ge=0.0, le=0.99)
