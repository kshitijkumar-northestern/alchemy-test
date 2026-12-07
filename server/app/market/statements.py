"""Financial statements from ``yf.Ticker``."""

import pandas as pd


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


def latest(statement: pd.DataFrame, item: str) -> float | None:
    """The most recent value of a line item; None when it's missing or blank."""
    try:
        value = statement.loc[item, statement.columns[0]]
        return None if pd.isna(value) else float(value)
    except (KeyError, IndexError, TypeError, ValueError):
        return None
