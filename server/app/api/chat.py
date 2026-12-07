"""Chat replies and the Gemini model menu."""

from fastapi import APIRouter

from ..schemas import ChatRequest, ChatResponse
from ..services import chat, gemini

router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/rag", response_model=ChatResponse)
async def rag_chat(req: ChatRequest):
    return await chat.answer(req)


@router.get("/models")
async def list_models():
    return gemini.model_menu()
