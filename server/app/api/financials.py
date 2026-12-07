"""Financial statements and ratio checks for one ticker."""

from fastapi import APIRouter, HTTPException

from ..services import financials as financials_service

router = APIRouter(prefix="/api", tags=["analytics"])


@router.get("/financials/{symbol}")
def financials(symbol: str):
    symbol = symbol.strip().upper()
    if not symbol:
        raise HTTPException(400, detail="Symbol required.")
    return financials_service.get_financials(symbol)
