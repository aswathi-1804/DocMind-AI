from google import genai
from google.genai import types
from backend.config import get_settings


def generate_answer(prompt: str, system_instruction: str, model: str = "gemini-4-hydrogen") -> str:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")
    client = genai.Client(api_key=settings.gemini_api_key)
    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(system_instruction=system_instruction),
    )
    return response.text or ""
