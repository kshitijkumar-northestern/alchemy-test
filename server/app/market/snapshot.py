"""A plain-text market snapshot for prompts and tools."""

import pandas as pd
import yfinance as yf

TRADING_DAYS = 252


def get_market_snapshot(ticker: str, period: str = "6mo") -> str:
    """Latest close, 20/50-day moving averages, period range, and annualized volatility.

    Problems come back as a sentence rather than an exception, since the text goes
    straight into a prompt.
    """
    ticker = ticker.upper().strip()
    try:
        data = yf.download(ticker, period=period, interval="1d", progress=False, auto_adjust=False)
    except Exception as exc:
        return f"Error fetching data for {ticker}: {exc}"

    if data.empty:
        return f"No market data available for {ticker}."

    close = data["Close"]
    if isinstance(data.columns, pd.MultiIndex):
        close = close.iloc[:, 0]
    close = close.dropna()
    if close.empty:
        return f"No valid close prices for {ticker}."

    returns = close.pct_change().dropna()
    volatility = f"{float(returns.std() * TRADING_DAYS**0.5):.2%}" if not returns.empty else "N/A"

    return "\n".join(
        [
            f"Ticker: {ticker}",
            f"Latest close: {float(close.iloc[-1]):.2f}",
            f"20-day MA: {float(close.rolling(20).mean().iloc[-1]):.2f}",
            f"50-day MA: {float(close.rolling(50).mean().iloc[-1]):.2f}",
            f"{period} range: {float(close.min()):.2f} – {float(close.max()):.2f}",
            f"Annualized volatility: {volatility}",
        ]
    )
