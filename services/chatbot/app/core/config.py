import os
from pathlib import Path
from pydantic_settings import BaseSettings

# Resolve backend root directory
BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


def _split_csv(value: str) -> list[str]:
    """Split comma/newline-separated env strings into unique stripped items."""
    items: list[str] = []
    for part in value.replace("\n", ",").split(","):
        cleaned = part.strip()
        if cleaned and cleaned not in items:
            items.append(cleaned)
    return items


class Settings(BaseSettings):
    # API Keys (single keys kept for backwards compatibility; *_KEYS accept comma-separated pools)
    GEMINI_API_KEY: str = ""
    GEMINI_API_KEYS: str = ""
    GEMINI_MODELS: str = ""

    OPENROUTER_API_KEY: str = ""
    OPENROUTER_API_KEYS: str = ""
    OPENROUTER_BASE_URL: str = "https://openrouter.ai/api/v1"
    OPENROUTER_MODELS: str = "google/gemini-2.5-flash-lite,openrouter/free"

    # Requesty (https://router.requesty.ai/v1) - OpenAI-compatible multi-model router
    REQUESTY_API_KEY: str = ""
    REQUESTY_API_KEYS: str = ""
    REQUESTY_BASE_URL: str = "https://router.requesty.ai/v1"
    REQUESTY_MODELS: str = "google/gemini-2.5-flash-lite,openai/gpt-4o-mini"

    # Provider priority & failover tuning
    LLM_PROVIDER_ORDER: str = "gemini,openrouter,requesty"
    LLM_KEY_COOLDOWN_SEC: int = 60
    LLM_REQUEST_TIMEOUT_SEC: float = 20.0
    LLM_ROTATE_KEYS: bool = False  # False = sticky active key until exhausted/rate-limited; True = round-robin

    PORT: int = 8005
    HOST: str = "0.0.0.0"

    # Model Configuration
    EMBEDDING_MODEL: str = "models/gemini-embedding-001"
    LLM_MODEL: str = "gemini-3.5-flash-lite"
    LLM_TEMPERATURE: float = 0.3

    def get_gemini_keys(self) -> list[str]:
        return _split_csv(f"{self.GEMINI_API_KEY},{self.GEMINI_API_KEYS}")

    def get_gemini_models(self) -> list[str]:
        return _split_csv(f"{self.LLM_MODEL},{self.GEMINI_MODELS}")

    def get_openrouter_keys(self) -> list[str]:
        return _split_csv(f"{self.OPENROUTER_API_KEY},{self.OPENROUTER_API_KEYS}")

    def get_openrouter_models(self) -> list[str]:
        return _split_csv(self.OPENROUTER_MODELS)

    def get_requesty_keys(self) -> list[str]:
        return _split_csv(f"{self.REQUESTY_API_KEY},{self.REQUESTY_API_KEYS}")

    def get_requesty_models(self) -> list[str]:
        return _split_csv(self.REQUESTY_MODELS)

    def get_provider_order(self) -> list[str]:
        return [p.lower() for p in _split_csv(self.LLM_PROVIDER_ORDER)]

    # Directory Paths
    CHROMA_PERSIST_DIR: str = str(BACKEND_DIR / "chroma_db")
    DATA_DIR: str = str(BACKEND_DIR / "data")
    PDF_DIR: str = str(BACKEND_DIR / "pdfs")

    # ChromaDB
    COLLECTION_NAME: str = "msbsvet_knowledge"

    # Website
    WEBSITE_BASE_URL: str = "https://msbsvet.edu.in"

    # RAG Settings
    CHUNK_SIZE: int = 1000
    CHUNK_OVERLAP: int = 200
    RAG_TOP_K: int = 5

    # Conversation Memory
    MAX_HISTORY_MESSAGES: int = 10

    # TTS Settings
    DEFAULT_TTS_ENGINE: str = "somya"  # Somya-IndicTTS GGUF 24kHz
    TTS_SERVER_URL: str = "http://127.0.0.1:8006"
    SOMYA_TTS_BASE_URL: str = ""
    SOMYA_TTS_API_KEY: str = ""
    TTS_CONNECT_TIMEOUT_SEC: float = 3.5
    TTS_READ_TIMEOUT_SEC: float = 30.0

    @property
    def effective_tts_url(self) -> str:
        """Normalized Somya TTS URL (precedence: SOMYA_TTS_BASE_URL -> TTS_SERVER_URL)."""
        raw = self.SOMYA_TTS_BASE_URL.strip() if self.SOMYA_TTS_BASE_URL else self.TTS_SERVER_URL.strip()
        url = raw.rstrip("/") if raw else "http://127.0.0.1:8006"
        if not (url.startswith("http://") or url.startswith("https://")):
            url = f"http://{url}"
        return url

    class Config:
        env_file = str(BACKEND_DIR / ".env")
        extra = "ignore"


settings = Settings()
