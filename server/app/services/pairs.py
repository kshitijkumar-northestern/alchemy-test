"""Pairs-trading backtest: hedge ratio, cointegration, rolling z-score, and P&L."""

import logging

import numpy as np
import pandas as pd
import yfinance as yf
from fastapi import HTTPException

from ..errors import first_line
from ..market.prices import aligned, closing_prices
from ..market.stats import cointegration, hedge_ratio
from ..schemas import PairsRequest
from ..utils.serialization import to_float
from . import gemini

logger = logging.getLogger(__name__)

MIN_OVERLAP_DAYS = 30
INSIGHT_TIMEOUT_S = 20  # the note is optional, so it gets a short deadline


def _window(req: PairsRequest) -> tuple[pd.Timestamp, pd.Timestamp]:
    today = pd.Timestamp.today().normalize()
    if req.start_date and req.end_date:
        try:
            start = pd.to_datetime(req.start_date).normalize()
            end = pd.to_datetime(req.end_date).normalize()
        except Exception:
            raise HTTPException(400, detail="Invalid date format. Use YYYY-MM-DD.")
        end = min(end, today)
        if start >= end:
            start = end - pd.Timedelta(days=365)
    else:
        end = today
        start = end - pd.Timedelta(days=365)
    return start, end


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


def _insight(sym_a, sym_b, start, end, beta, p_val, trades, cum) -> str | None:
    """A short AI-written note on the result. Optional: the backtest returns without it."""
    try:
        prompt = (
            f"You are George Soros. Pairs trade backtest: {sym_a} vs {sym_b}, "
            f"{start.date()} to {end.date()}, hedge ratio {beta:.4f}, "
            f"coint p-value {p_val}, {trades} trades, "
            f"cumulative return {to_float(cum - 1)}. "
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

    start, end = _window(req)
    prices = _prices(sym_a, sym_b, start, end)

    sa, sb = aligned(prices, sym_a, sym_b)
    if len(sa) < MIN_OVERLAP_DAYS:
        raise HTTPException(404, detail="Need 30+ overlapping trading days.")

    beta = hedge_ratio(sa, sb)
    try:
        coint_stat, p_val = cointegration(sa, sb)
    except Exception:  # e.g. a constant series; the backtest still runs without the test
        coint_stat = p_val = None

    # Spread + z-score
    spread = sa - beta * sb
    win = req.rolling_window
    half = max(2, win // 2)
    rm = spread.rolling(win, min_periods=half).mean()
    rs = spread.rolling(win, min_periods=half).std().replace(0, np.nan)
    z = (spread - rm) / rs.fillna(rs.mean() or 1e-9)

    ret_a, ret_b = sa.pct_change().fillna(0), sb.pct_change().fillna(0)
    eu, el = rm + req.z_threshold * rs, rm - req.z_threshold * rs

    spread_out = [
        {
            "date": str(t.date()),
            "spread": to_float(spread[t]),
            "mean": to_float(rm[t]),
            "entryUpper": to_float(eu[t]),
            "entryLower": to_float(el[t]),
        }
        for t in spread.index
    ]

    # Backtest: short the spread above +entry, long below -entry, flat inside +/-exit
    pos, trades, cum = 0, 0, 1.0
    z_out, pnl_out = [], []
    for i in range(1, len(z)):
        dt = str(z.index[i].date())
        zv = to_float(z.iloc[i])
        z_out.append({"date": dt, "z": zv})
        if zv is not None:
            if pos == 0:
                if zv > req.z_threshold:
                    pos, trades = -1, trades + 1
                elif zv < -req.z_threshold:
                    pos, trades = 1, trades + 1
            elif abs(zv) < req.exit_z:
                pos = 0
        pnl = pos * (float(ret_a.iloc[i]) - beta * float(ret_b.iloc[i]))
        cum *= 1 + pnl
        pnl_out.append({"date": dt, "cumulativeReturn": to_float(cum - 1)})

    price_out = [
        {"date": str(t.date()), "priceA": to_float(sa[t]), "priceB": to_float(sb[t])} for t in sa.index[-300:]
    ]

    insight = _insight(sym_a, sym_b, start, end, beta, p_val, trades, cum)

    out = {
        "symbols": {"A": sym_a, "B": sym_b},
        "dateRange": {"start": str(start.date()), "end": str(end.date())},
        "hedgeRatio": to_float(beta),
        "cointegrationPValue": to_float(p_val),
        "cointegrationTestStatistic": to_float(coint_stat),
        "cointegrationInterpretation": (
            "Cointegrated (p < 0.05)"
            if p_val is not None and p_val < 0.05
            else "Not cointegrated (p >= 0.05)"
            if p_val is not None
            else "Cointegration test unavailable"
        ),
        "latestZScore": to_float(z.iloc[-1]) if len(z) else None,
        "trades": trades,
        "cumulativeReturn": to_float(cum - 1),
        "entryZ": req.z_threshold,
        "exitZ": req.exit_z,
        "rollingWindow": win,
        "zHistory": z_out[-200:],
        "spreadSeries": spread_out[-300:],
        "pnlSeries": pnl_out[-300:],
        "priceSeries": price_out,
    }
    if insight:
        out["sorosInsight"] = insight
    return out
