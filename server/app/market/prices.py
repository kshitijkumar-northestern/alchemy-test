"""Daily prices from ``yf.download`` frames."""

import pandas as pd


def closing_prices(raw: pd.DataFrame) -> pd.DataFrame | pd.Series | None:
    """Adjusted closes when the download has them, else closes; None when it has neither.

    Multi-symbol downloads give one column per symbol.
    """
    for field in ("Adj Close", "Close"):
        if field in raw.columns.get_level_values(0):
            return raw[field]
    return None


def backtest_window(
    start_date: str | None, end_date: str | None, today: pd.Timestamp | None = None
) -> tuple[pd.Timestamp, pd.Timestamp]:
    """The [start, end) dates of a backtest, for ``yf.download``; the Pairs page and chat share it.

    Either date may be missing. The end defaults to today and never passes it. The start defaults
    to 365 days before the end, which is also the fallback for a start on or after the end. Raises
    ValueError for a date that doesn't parse.
    """
    today = (today or pd.Timestamp.today()).normalize()
    end = min(pd.to_datetime(end_date).normalize(), today) if end_date else today
    start = pd.to_datetime(start_date).normalize() if start_date else None
    if start is None or start >= end:
        start = end - pd.Timedelta(days=365)
    return start, end


def aligned(prices: pd.DataFrame, sym_a: str, sym_b: str) -> tuple[pd.Series, pd.Series]:
    """Both symbols' prices on the trading days they share."""
    a, b = prices[sym_a].dropna(), prices[sym_b].dropna()
    common = a.index.intersection(b.index)
    return a.loc[common], b.loc[common]
