"""Financial statements from ``yf.Ticker``."""

import pandas as pd

# Yahoo labels revenue "Total Revenue" in older statements and "Operating Revenue" in newer ones,
# which have no "Total Revenue" row. Read them in this order.
REVENUE_ITEMS = ("Total Revenue", "Operating Revenue")


def first_statement(ticker, *names: str) -> pd.DataFrame:
    """The first non-empty statement among yfinance's aliases for it, else an empty frame.

    yfinance exposes the same statement under several names across versions
    (``financials`` / ``income_stmt`` / ``get_income_stmt()``), and any of them can raise.
    """
    for name in names:
        try:
            frame = getattr(ticker, name, None)
            if callable(frame):
                frame = frame()
            if frame is not None and not frame.empty:
                return frame
        except Exception:
            continue
    return pd.DataFrame()


def latest(statement: pd.DataFrame, *items: str) -> float | None:
    """The most recent value of the first line item that has one; None when all are missing or blank."""
    for item in items:
        try:
            value = statement.loc[item, statement.columns[0]]
            if not pd.isna(value):
                return float(value)
        except (KeyError, IndexError, TypeError, ValueError):
            continue
    return None
