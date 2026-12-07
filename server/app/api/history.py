"""Saved conversations."""

import re
import uuid

from fastapi import APIRouter, HTTPException

from ..schemas import ChatSaveRequest
from ..services import history

router = APIRouter(prefix="/api/history", tags=["history"])

_CHAT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _safe_chat_id(chat_id: str) -> str:
    """Chat ids become file names, so only allow a safe character set."""
    if not chat_id or not _CHAT_ID_RE.match(chat_id):
        raise HTTPException(400, detail="Invalid chat id.")
    return chat_id


@router.get("")
def list_chats():
    return history.list_chats()


@router.get("/{chat_id}")
def get_chat(chat_id: str):
    chat = history.get_chat(_safe_chat_id(chat_id))
    if chat is None:
        raise HTTPException(404, detail="Chat not found.")
    return chat


@router.post("")
def save_chat(req: ChatSaveRequest):
    chat_id = _safe_chat_id(req.id) if req.id else str(uuid.uuid4())
    return history.save_chat(chat_id, req.title, [m.model_dump() for m in req.messages])


@router.delete("/{chat_id}")
def delete_chat(chat_id: str):
    history.delete_chat(_safe_chat_id(chat_id))
    return {"ok": True}
