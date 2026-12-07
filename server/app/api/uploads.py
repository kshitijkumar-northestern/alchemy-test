"""Spreadsheet upload for chat context."""

import asyncio
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile

from .. import config
from ..services import uploads

router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/upload")
async def upload(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(400, detail="No file provided.")
    ext = Path(file.filename).suffix.lower()
    if ext not in config.UPLOAD_EXTENSIONS:
        raise HTTPException(400, detail=f"Unsupported type '{ext}'. Use .xlsx, .xls, or .csv.")

    # One byte past the limit is enough to know the file is too large.
    content = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(400, detail="File too large (max 10MB).")

    try:
        result = await asyncio.to_thread(uploads.summarize, content, file.filename)
    except Exception as exc:
        raise HTTPException(400, detail=f"Parse failed: {exc}")

    result["file_id"] = await asyncio.to_thread(uploads.store, content, ext)
    return result
