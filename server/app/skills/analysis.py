"""The skill handlers: live market data and Soros-style analysis, each returning a JSON-able dict."""

import pandas as pd
import yfinance as yf

from ..market import pairs_model, snapshot
from ..market.pairs_model import ENTRY_SIGMA, backtest
from ..market.prices import aligned, backtest_window, closing_prices
from ..market.statements import first_statement, latest
from ..market.stats import cointegration
from ..utils.serialization import to_float

MIN_OVERLAP_DAYS = 30
PAIRS_MODEL = f"The Pairs page's model, the professor's from the assignment: {pairs_model.DESCRIPTION}"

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


def _pair_position(sym_a: str, sym_b: str, position: int) -> tuple[str, str]:
    """The model's position at the last close, as a name and a trading signal."""
    if position < 0:
        return (
            "short the spread",
            f"Short the spread: SHORT {sym_a} / LONG {sym_b} until it is back near its mean",
        )
    if position > 0:
        return (
            "long the spread",
            f"Long the spread: LONG {sym_a} / SHORT {sym_b} until it is back near its mean",
        )
    return "flat", f"Flat: no open position; one opens if the spread moves beyond mean +/- {ENTRY_SIGMA} std"


def run_pairs_backtest(
    ticker1: str, ticker2: str, period: str = "1y", start_date: str | None = None, end_date: str | None = None
) -> dict:
    """The Pairs page's model on two tickers: cointegration, hedge ratio, position, and backtest return."""
    sym_a, sym_b = ticker1.upper().strip(), ticker2.upper().strip()
    if not sym_a or not sym_b:
        return {"error": "Both ticker symbols are required"}
    if sym_a == sym_b:
        return {"error": "Pick two different ticker symbols"}

    # Dates take precedence over the period, and are read exactly as the Pairs page reads them. The
    # default period is the page's default window too, so chat and page agree when neither has dates.
    if start_date or end_date or period == "1y":
        try:
            start, end = backtest_window(start_date, end_date)
        except (ValueError, TypeError):
            return {"error": "Invalid date format. Use YYYY-MM-DD."}
        window = {"start": start, "end": end}
        label = f"{start.date()} to {end.date()}" if start_date or end_date else period
    else:
        window, label = {"period": period}, period
    try:
        raw = yf.download([sym_a, sym_b], **window, auto_adjust=False, progress=False)
        if raw is None or raw.empty:
            return {"error": "Failed to download price data"}

        prices = closing_prices(raw)
        if not isinstance(prices, pd.DataFrame) or sym_a not in prices.columns or sym_b not in prices.columns:
            return {"error": f"No data for one or both symbols: {sym_a}, {sym_b}"}

        a, b = aligned(prices, sym_a, sym_b)
        if len(a) < MIN_OVERLAP_DAYS:
            return {"error": "Need at least 30 overlapping trading days"}

        try:  # as on the Pairs page, the backtest still runs without the test
            p_value = to_float(cointegration(a, b)[1])
        except Exception:
            p_value = None
        bt = backtest(a, b)
        position, signal = _pair_position(sym_a, sym_b, int(bt.position.iloc[-1]))
        beta, latest_z, final_return = (to_float(v) for v in (bt.beta, bt.z.iloc[-1], bt.final_return))

        cointegrated = p_value < 0.05 if p_value is not None else None
        return {
            "pair": f"{sym_a} / {sym_b}",
            "period": label,
            "model": PAIRS_MODEL,
            "hedge_ratio": round(beta, 4) if beta is not None else None,
            "cointegration_p_value": round(p_value, 4) if p_value is not None else None,
            "cointegrated": cointegrated,
            "cointegration_note": (
                "Cointegration test unavailable"
                if cointegrated is None
                else "Statistically cointegrated — pair trading supported (p < 0.05)"
                if cointegrated
                else "Not cointegrated — pair trading carries higher risk"
            ),
            "latest_z_score": round(latest_z, 3) if latest_z is not None else None,
            "position": position,
            "signal": signal,
            "trades": bt.trades,
            "cumulative_return_pct": round(final_return * 100, 2) if final_return is not None else None,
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
