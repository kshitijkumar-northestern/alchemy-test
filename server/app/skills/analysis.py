"""The skill handlers: live market data and Soros-style analysis, each returning a JSON-able dict."""

import numpy as np
import pandas as pd
import yfinance as yf

from ..market import snapshot
from ..market.prices import aligned, closing_prices
from ..market.statements import first_statement, latest
from ..market.stats import cointegration, hedge_ratio

MIN_OVERLAP_DAYS = 30
Z_WINDOW, Z_MIN_PERIODS = 60, 20
Z_ENTRY, Z_EXIT = 1.5, 0.3

REWARD_TO_RISK = 2.0  # assumed by the Kelly sizing
MAX_POSITION = 0.30  # of the portfolio, whatever the Kelly fraction says


def get_market_snapshot(ticker: str) -> dict:
    ticker = ticker.upper().strip()
    return {"ticker": ticker, "snapshot": snapshot.get_market_snapshot(ticker)}


def _pct(num: float | None, den: float | None) -> float | None:
    return round(num / den * 100, 2) if num is not None and den else None


def analyze_financials(symbol: str) -> dict:
    """The latest annual statements scored against Soros-style quality checks."""
    symbol = symbol.upper().strip()
    try:
        stock = yf.Ticker(symbol)
        income = first_statement(stock, "financials", "income_stmt")
        balance = first_statement(stock, "balance_sheet", "get_balance_sheet")
        if income.empty:
            return {"error": f"No financial data found for {symbol}"}

        revenue = latest(income, "Total Revenue")
        gross_profit = latest(income, "Gross Profit")
        liabilities = latest(balance, "Total Liabilities Net Minority Interest")
        equity = latest(balance, "Total Equity Gross Minority Interest")

        gross_margin = _pct(gross_profit, revenue)
        net_margin = _pct(latest(income, "Net Income"), revenue)
        debt_equity = round(liabilities / equity, 2) if liabilities is not None and equity else None
        interest_share = _pct(latest(income, "Interest Expense"), latest(income, "Operating Income"))
        sga_share = _pct(latest(income, "Selling General And Administration"), gross_profit)

        checks = [
            ("gross_margin_pct", gross_margin, "> 40%", lambda v: v >= 40),
            ("net_margin_pct", net_margin, "> 20%", lambda v: v >= 20),
            ("debt_to_equity", debt_equity, "< 1.0", lambda v: v < 1.0),
            ("interest_expense_pct_of_op_income", interest_share, "< 15%", lambda v: v < 15),
            ("sga_pct_of_gross_profit", sga_share, "< 30%", lambda v: v < 30),
        ]
        criteria = {
            key: {"value": value, "rule": rule, "meets": passes(value)}
            for key, value, rule, passes in checks
            if value is not None
        }
        met = sum(c["meets"] for c in criteria.values())
        return {
            "symbol": symbol,
            "soros_criteria_met": f"{met}/{len(criteria)}",
            "ratios": criteria,
            "note": "Educational analysis only. Not investment advice.",
        }
    except Exception as exc:
        return {"error": str(exc)}


def _pair_signal(sym_a: str, sym_b: str, z: float | None) -> str:
    if z is not None:
        if z > Z_ENTRY:
            return f"Spread extended: SHORT {sym_a} / LONG {sym_b}"
        if z < -Z_ENTRY:
            return f"Spread compressed: LONG {sym_a} / SHORT {sym_b}"
        if abs(z) < Z_EXIT:
            return "Mean-reversion complete — consider exiting the pair"
    return "Neutral — spread near equilibrium"


def run_pairs_backtest(ticker1: str, ticker2: str, period: str = "1y") -> dict:
    """Cointegration and the current spread z-score for a pair, with a mean-reversion signal."""
    sym_a, sym_b = ticker1.upper().strip(), ticker2.upper().strip()
    if not sym_a or not sym_b:
        return {"error": "Both ticker symbols are required"}

    try:
        raw = yf.download([sym_a, sym_b], period=period, auto_adjust=False, progress=False)
        if raw is None or raw.empty:
            return {"error": "Failed to download price data"}

        prices = closing_prices(raw)
        if not isinstance(prices, pd.DataFrame) or sym_a not in prices.columns or sym_b not in prices.columns:
            return {"error": f"No data for one or both symbols: {sym_a}, {sym_b}"}

        a, b = aligned(prices, sym_a, sym_b)
        if len(a) < MIN_OVERLAP_DAYS:
            return {"error": "Need at least 30 overlapping trading days"}

        beta = hedge_ratio(a, b)
        _, p_value = cointegration(a, b)
        p_value = round(p_value, 4)

        spread = a - beta * b
        mean = spread.rolling(Z_WINDOW, min_periods=Z_MIN_PERIODS).mean()
        std = spread.rolling(Z_WINDOW, min_periods=Z_MIN_PERIODS).std().replace(0, np.nan)
        z = ((spread - mean) / std).dropna()
        latest_z = round(float(z.iloc[-1]), 3) if not z.empty else None

        cointegrated = p_value < 0.05
        return {
            "pair": f"{sym_a} / {sym_b}",
            "period": period,
            "hedge_ratio": round(beta, 4),
            "cointegration_p_value": p_value,
            "cointegrated": cointegrated,
            "cointegration_note": (
                "Statistically cointegrated — pair trading supported (p < 0.05)"
                if cointegrated
                else "Not cointegrated — pair trading carries higher risk"
            ),
            "latest_z_score": latest_z,
            "signal": _pair_signal(sym_a, sym_b, latest_z),
        }
    except Exception as exc:
        return {"error": str(exc)}


def calculate_position_size(portfolio_value: float, conviction: float, stop_loss_pct: float) -> dict:
    """Half-Kelly sizing at an assumed 2:1 reward/risk, capped at 30% of the portfolio."""
    conviction = max(0.0, min(1.0, float(conviction)))
    stop_loss_pct = max(0.001, abs(float(stop_loss_pct)))
    portfolio_value = max(1.0, float(portfolio_value))

    kelly = max(0.0, conviction - (1 - conviction) / REWARD_TO_RISK)
    half_kelly = kelly * 0.5  # fractional Kelly for safety

    # The risk budget is what a stop-out may cost, so position = budget / stop distance.
    risk_budget = portfolio_value * half_kelly
    recommended = round(min(risk_budget / stop_loss_pct, portfolio_value * MAX_POSITION), 2)

    if conviction >= 0.75:
        rationale = "High conviction — Soros would press hard; 'go for the jugular' territory."
    elif conviction >= 0.50:
        rationale = "Moderate conviction — size in, leave room to add as thesis confirms."
    else:
        rationale = "Low conviction — toe-in-the-water; wait for confirming signals before adding."

    return {
        "portfolio_value_usd": portfolio_value,
        "conviction": conviction,
        "stop_loss_pct": f"{stop_loss_pct:.1%}",
        "kelly_fraction": round(kelly, 4),
        "half_kelly_fraction": round(half_kelly, 4),
        "recommended_position_usd": recommended,
        "pct_of_portfolio": round(recommended / portfolio_value * 100, 1),
        "max_loss_if_stopped_usd": round(recommended * stop_loss_pct, 2),
        "soros_rationale": rationale,
        "note": "Educational only. Kelly criterion with 2:1 reward/risk assumption. Not investment advice.",
    }


def _reflexivity_signals(momentum: float, pe: float | None, eps_growth: float | None, peg: float | None):
    """Score adjustments from 50 (neutral), each with the reason shown to the model."""
    if momentum > 0.50:
        yield 20, f"Strong 12-month price momentum: {momentum:.1%}"
    elif momentum > 0.20:
        yield 10, f"Positive 12-month momentum: {momentum:.1%}"
    elif momentum < -0.20:
        yield -20, f"Negative 12-month momentum: {momentum:.1%}"

    if pe is not None:
        if pe > 50:
            yield 15, f"Elevated P/E ({pe:.1f}x) — narrative premium present"
        elif pe < 12:
            yield -15, f"Low P/E ({pe:.1f}x) — potential undervaluation"

    if eps_growth is not None:
        gap = momentum - eps_growth
        if gap > 0.40:
            yield (
                15,
                f"Price ({momentum:.1%}) outrunning earnings growth ({eps_growth:.1%}) — reflexivity gap",
            )
        elif gap < -0.30:
            yield -10, f"Earnings ({eps_growth:.1%}) outpacing price ({momentum:.1%}) — potential reversion"

    if peg is not None and peg > 3.0:
        yield 10, f"High PEG ratio ({peg:.1f}) — speculative premium above growth"


def _reflexivity_reading(score: int) -> tuple[str, str]:
    if score >= 65:
        return "Self-Reinforcing (Bullish Reflexivity)", (
            "Bullish bias is pushing prices higher, reinforcing the narrative — a classic "
            "Soros reflexivity loop. These loops eventually reverse sharply when the "
            "prevailing bias is challenged by reality."
        )
    if score <= 35:
        return "Self-Correcting (Bearish Reflexivity)", (
            "Price decline reinforces negative sentiment despite fundamentals, potentially "
            "overshooting to the downside. Soros would look for the catalyst that breaks "
            "the loop and allows fundamentals to reassert."
        )
    return "Neutral / Transitional", (
        "No dominant reflexivity signal. The market is not yet in a self-reinforcing "
        "trend. Soros would watch for a trigger that could initiate a loop in either direction."
    )


def assess_reflexivity(ticker: str) -> dict:
    """Score 0-100 for how far price momentum has run ahead of (or behind) earnings."""
    ticker = ticker.upper().strip()
    try:
        stock = yf.Ticker(ticker)
        info = stock.info or {}
        history = stock.history(period="1y")
        if history.empty:
            return {"error": f"No price history available for {ticker}"}

        closes = history["Close"]
        momentum = float((closes.iloc[-1] - closes.iloc[0]) / closes.iloc[0])
        pe = info.get("trailingPE") or info.get("forwardPE")
        eps_growth = info.get("earningsGrowth")
        peg = info.get("trailingPegRatio") or info.get("pegRatio")

        signals = list(_reflexivity_signals(momentum, pe, eps_growth, peg))
        score = max(0, min(100, 50 + sum(points for points, _ in signals)))
        direction, interpretation = _reflexivity_reading(score)

        return {
            "ticker": ticker,
            "reflexivity_score": score,
            "direction": direction,
            "interpretation": interpretation,
            "signals": [reason for _, reason in signals],
            "price_momentum_12m": f"{momentum:.1%}",
            "pe_ratio": round(float(pe), 1) if pe else None,
            "eps_growth": f"{eps_growth:.1%}" if eps_growth is not None else "N/A",
            "peg_ratio": round(float(peg), 2) if peg else None,
            "note": "Educational analysis based on Soros reflexivity theory. Not investment advice.",
        }
    except Exception as exc:
        return {"error": str(exc)}
