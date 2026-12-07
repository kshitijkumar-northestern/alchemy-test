"""Pairs-trading backtest endpoint.

Handlers that do blocking work (market data, file IO) are plain ``def``: FastAPI runs
them in its worker threads so they never stall the event loop.
"""

from fastapi import APIRouter

from ..schemas import PairsRequest
from ..services import pairs

router = APIRouter(prefix="/api", tags=["analytics"])


@router.post("/pairs")
def pairs_trade(req: PairsRequest):
    return pairs.run_backtest(req)
