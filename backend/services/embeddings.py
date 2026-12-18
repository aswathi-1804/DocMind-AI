from typing import List
from google import genai
from backend.config import get_settings


def embed_texts(texts: List[str], model: str = "gemini-embedding-2") -> List[List[float]]:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured in environment.")
    client = genai.Client(api_key=settings.gemini_api_key)
    result = client.models.embed_content(model=model, contents=texts)
    return [list(item.values) for item in (result.embeddings or [])]
