from langchain_google_genai import GoogleGenerativeAIEmbeddings
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

# Singleton embedding instance
_embeddings_instance = None


def _primary_gemini_key() -> str:
    keys = settings.get_gemini_keys()
    if not keys:
        logger.error("No GEMINI_API_KEY / GEMINI_API_KEYS configured. Embeddings will fail.")
        raise ValueError("GEMINI_API_KEY or GEMINI_API_KEYS is required for embeddings")
    return keys[0]


def get_embeddings() -> GoogleGenerativeAIEmbeddings:
    """Get the singleton embedding model instance.

    Uses gemini-embedding-001 which supports up to 2048 tokens
    and produces 768-dimensional vectors.
    """
    global _embeddings_instance
    if _embeddings_instance is None:
        api_key = _primary_gemini_key()
        _embeddings_instance = GoogleGenerativeAIEmbeddings(
            model=settings.EMBEDDING_MODEL,
            google_api_key=api_key,
            task_type="retrieval_document"
        )
        logger.info(f"Initialized embedding model: {settings.EMBEDDING_MODEL}")

    return _embeddings_instance


def get_query_embeddings() -> GoogleGenerativeAIEmbeddings:
    """Get embeddings configured for query (retrieval_query task type)."""
    api_key = _primary_gemini_key()
    return GoogleGenerativeAIEmbeddings(
        model=settings.EMBEDDING_MODEL,
        google_api_key=api_key,
        task_type="retrieval_query"
    )
