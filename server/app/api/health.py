"""Liveness and knowledge-base status."""

from fastapi import APIRouter

from ..services import knowledge_base

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    rag = knowledge_base.get_service()
    return {"status": "ok" if rag else "error", "rag_error": knowledge_base.load_error()}
