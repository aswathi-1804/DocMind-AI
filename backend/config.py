from functools import lru_cache
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    app_name: str = "DocuMind AI"
    gemini_api_key: str = ""
    generation_model: str = "gemini-4-hydrogen"
    embedding_model: str = "gemini-embedding-2"
    vector_backend: str = "chromadb"
    chroma_persist_dir: str = "./chroma_db"
    chroma_collection: str = "documind_chunks"
    qdrant_url: str = ""
    qdrant_api_key: str = ""
    qdrant_collection: str = "documind_chunks"
    max_file_size_bytes: int = 25 * 1024 * 1024
    default_chunk_size: int = 800
    default_chunk_overlap: int = 120
    default_min_chunk_size: int = 100
    default_top_k: int = 5
    default_similarity_threshold: float = 0.25

    class Config:
        env_file = ".env"
        extra = "ignore"


@lru_cache
def get_settings() -> Settings:
    return Settings()
