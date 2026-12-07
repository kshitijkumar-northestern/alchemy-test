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


def aligned(prices: pd.DataFrame, sym_a: str, sym_b: str) -> tuple[pd.Series, pd.Series]:
    """Both symbols' prices on the trading days they share."""
    a, b = prices[sym_a].dropna(), prices[sym_b].dropna()
    common = a.index.intersection(b.index)
    return a.loc[common], b.loc[common]
