"""The Soros Q&A retrieval index, loaded once per process."""

import logging
import threading

from ..rag import RAGService, create_default_rag_service

logger = logging.getLogger(__name__)

_service: RAGService | None = None
_error: str | None = None
_lock = threading.Lock()


def load() -> None:
    """Build the index on first use. A failure is remembered rather than retried per request."""
    global _service, _error
    if _service or _error:
        return
    with _lock:
        if _service or _error:
            return
        try:
            _service = create_default_rag_service()
            logger.info("RAG service initialized.")
        except Exception as exc:
            _error = str(exc)
            logger.exception("RAG init failed: %s", exc)


def get_service() -> RAGService | None:
    load()
    return _service


def load_error() -> str | None:
    return _error
