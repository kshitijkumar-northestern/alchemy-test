"""Pairs-trading backtest endpoint: market data in, the professor's model (market/pairs_model.py) out."""

import logging

import pandas as pd
import yfinance as yf
from fastapi import HTTPException

from ..errors import first_line
from ..market import pairs_model
from ..market.prices import aligned, backtest_window, closing_prices
from ..market.stats import cointegration
from ..schemas import PairsRequest
from ..utils.serialization import to_float
from . import gemini

logger = logging.getLogger(__name__)

MIN_OVERLAP_DAYS = 30
INSIGHT_TIMEOUT_S = 20  # the note is optional, so it gets a short deadline


def _window(req: PairsRequest) -> tuple[pd.Timestamp, pd.Timestamp]:
    try:
        return backtest_window(req.start_date, req.end_date)
    except (ValueError, TypeError):
        raise HTTPException(400, detail="Invalid date format. Use YYYY-MM-DD.")


def _prices(sym_a: str, sym_b: str, start, end) -> pd.DataFrame:
    try:
        raw = yf.download([sym_a, sym_b], start=start, end=end, auto_adjust=False, progress=False)
    except Exception as exc:
        if "Too Many Requests" in str(exc):
            raise HTTPException(429, detail="Rate limited, retry shortly.")
        raise HTTPException(500, detail=f"Download failed: {exc}")
    if raw is None or raw.empty:
        raise HTTPException(429, detail="Price data unavailable, retry shortly.")

    prices = closing_prices(raw)
    if isinstance(prices, pd.Series):
        prices = prices.to_frame()
    if prices is None or prices.empty or prices.isna().all().any():
        raise HTTPException(404, detail="No price data for one or both symbols.")
    for s in [sym_a, sym_b]:
        if s not in prices.columns:
            raise HTTPException(404, detail=f"No data for {s}.")
    return prices


def _interpretation(tested: bool, p_value: float | None) -> str:
    if not tested:
        return "Cointegration test not run"
    if p_value is None:
        return "Cointegration test unavailable"
    return "Cointegrated (p < 0.05)" if p_value < 0.05 else "Not cointegrated (p >= 0.05)"


def _insight(sym_a, sym_b, start, end, beta, coint_note, trades, final_return) -> str | None:
    """A short AI-written note on the result. Optional: the backtest returns without it."""
    try:
        prompt = (
            f"You are George Soros. Pairs trade backtest: {sym_a} vs {sym_b}, "
            f"{start.date()} to {end.date()}, hedge ratio {beta:.4f}, "
            f"{coint_note}, {trades} trades, "
            f"cumulative return {'unavailable' if final_return is None else f'{final_return:+.2%}'}. "
            f"Give 3 bullet insights and one action (cut/press/hedge/wait). "
            f"Reflect reflexivity and risk."
        )
        return gemini.generate_text(prompt, INSIGHT_TIMEOUT_S)
    except Exception as exc:
        logger.warning("Pairs insight skipped: %s", first_line(exc))
        return None


def run_backtest(req: PairsRequest) -> dict:
    sym_a, sym_b = req.stock1.strip().upper(), req.stock2.strip().upper()
    if not sym_a or not sym_b:
        raise HTTPException(400, detail="Both symbols required.")
    if sym_a == sym_b:
        raise HTTPException(400, detail="Pick two different symbols.")

    start, end = _window(req)
    prices = _prices(sym_a, sym_b, start, end)

    y, x = aligned(prices, sym_a, sym_b)
    if len(y) < MIN_OVERLAP_DAYS:
        raise HTTPException(404, detail="Need 30+ overlapping trading days.")

    coint_stat = p_value = None
    if req.run_cointegration:
        try:
            coint_stat, p_value = (to_float(v) for v in cointegration(y, x))
        except Exception as exc:  # the backtest still runs without the test
            logger.warning("Cointegration test skipped: %s", first_line(exc))
    interpretation = _interpretation(req.run_cointegration, p_value)

    bt = pairs_model.backtest(y, x)

    dates = [str(t.date()) for t in bt.spread.index]
    spread_out = [
        {
            "date": d,
            "spread": to_float(s),
            "mean": to_float(bt.mean),
            "entryUpper": to_float(bt.upper),
            "entryLower": to_float(bt.lower),
        }
        for d, s in zip(dates, bt.spread, strict=True)
    ]
    z_out = [{"date": d, "z": to_float(v)} for d, v in zip(dates, bt.z, strict=True)]
    # Returns start on the second day, the first one with a previous close.
    pnl_out = [
        {"date": d, "cumulativeReturn": to_float(c - 1), "position": int(p)}
        for d, c, p in zip(dates[1:], bt.cumulative.iloc[1:], bt.position.iloc[1:], strict=True)
    ]
    price_out = [
        {"date": d, "priceA": to_float(a), "priceB": to_float(b)} for d, a, b in zip(dates, y, x, strict=True)
    ]
    final_return = to_float(bt.final_return)

    coint_note = f"cointegration p-value {p_value:.4f}" if p_value is not None else interpretation.lower()
    insight = _insight(sym_a, sym_b, start, end, bt.beta, coint_note, bt.trades, final_return)

    out = {
        "symbols": {"A": sym_a, "B": sym_b},
        "dateRange": {"start": str(start.date()), "end": str(end.date())},
        "tradingDays": len(bt.spread),
        "hedgeRatio": to_float(bt.beta),
        "cointegrationPValue": p_value,
        "cointegrationTestStatistic": coint_stat,
        "cointegrationInterpretation": interpretation,
        "latestZScore": to_float(bt.z.iloc[-1]),
        "trades": bt.trades,
        "cumulativeReturn": final_return,
        "entryZ": pairs_model.ENTRY_SIGMA,
        "exitZ": pairs_model.EXIT_SIGMA,
        "zHistory": z_out,
        "spreadSeries": spread_out,
        "pnlSeries": pnl_out,
        "priceSeries": price_out,
    }
    if insight:
        out["sorosInsight"] = insight
    return out
