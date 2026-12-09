"""Deterministic stand-ins for yfinance, so analysis tests never touch the network."""

from pathlib import Path

import numpy as np
import pandas as pd

FIXTURES = Path(__file__).parent / "fixtures"


def recorded_gold_bitcoin(start, end):
    """Real GC=F and BTC-USD daily prices for 2025, recorded from Yahoo Finance on 2026-12-09.

    Shaped and sliced like ``yf.download`` (end date exclusive). Gold has no weekend rows, as in
    the live download. The reference results in test_pairs.py use these two assets.
    """
    df = pd.read_csv(FIXTURES / "gold_bitcoin_2025.csv", index_col="date", parse_dates=True)
    df = df.loc[(df.index >= pd.Timestamp(start)) & (df.index < pd.Timestamp(end))]
    fields = {"adj_close": "Adj Close", "close": "Close"}
    df.columns = pd.MultiIndex.from_tuples(
        [(fields[f], t) for f, t in (c.split(":") for c in df.columns)], names=["Price", "Ticker"]
    )
    return df


def price_frame(symbols=("SPY", "IWM"), days=260, seed=7, multi_index=True):
    """Daily closes shaped like ``yf.download``: B is a random walk, A tracks 2*B plus noise."""
    rng = np.random.default_rng(seed)
    index = pd.bdate_range("2025-01-02", periods=days)
    b = 100 + np.cumsum(rng.normal(0, 1, days))
    a = 2 * b + rng.normal(0, 1.5, days) + 20
    closes = {symbols[0]: a, symbols[1]: b}
    if not multi_index:
        return pd.DataFrame({"Close": closes[symbols[0]], "Adj Close": closes[symbols[0]]}, index=index)
    frames = {
        (field, sym): values * (1.0 if field == "Close" else 0.99)
        for field in ("Adj Close", "Close")
        for sym, values in closes.items()
    }
    df = pd.DataFrame(frames, index=index)
    df.columns = pd.MultiIndex.from_tuples(df.columns, names=["Price", "Ticker"])
    return df


def statements():
    """Income statement, balance sheet, and cash flow shaped like yfinance's (newest column first)."""
    cols = pd.to_datetime(["2025-09-30", "2024-09-30", "2023-09-30", "2022-09-30"])
    income = pd.DataFrame(
        {
            c: v
            for c, v in zip(
                cols,
                [
                    [400e9, 186e9, 26e9, 31e9, 11e9, 3e9, 125e9, 110e9],
                    [391e9, 180e9, 26e9, 30e9, 11e9, 3e9, 123e9, 94e9],
                    [383e9, 169e9, 25e9, 29e9, 11e9, np.nan, 114e9, 97e9],
                    [394e9, 171e9, 25e9, 26e9, 11e9, 2.9e9, 119e9, 100e9],
                ],
                strict=True,
            )
        },
        index=[
            "Total Revenue",
            "Gross Profit",
            "Selling General And Administration",
            "Research And Development",
            "Reconciled Depreciation",
            "Interest Expense",
            "Operating Income",
            "Net Income",
        ],
    )
    balance = pd.DataFrame(
        {c: [55e9, 20e9, 290e9, 75e9] for c in cols},
        index=[
            "Cash And Cash Equivalents",
            "Current Debt",
            "Total Liabilities Net Minority Interest",
            "Total Equity Gross Minority Interest",
        ],
    )
    cashflow = pd.DataFrame({c: [-12e9] for c in cols}, index=["Capital Expenditure"])
    return income, balance, cashflow


def operating_revenue_layout(income):
    """Yahoo's newer income statement: no "Total Revenue" row. Revenue is "Operating Revenue", listed
    after two cost-of-revenue rows, so a loose search for "revenue" finds a cost first."""
    income = income.rename(index={"Total Revenue": "Operating Revenue"})
    cost = income.loc["Operating Revenue"] - income.loc["Gross Profit"]
    costs = pd.DataFrame([cost, cost], index=["Reconciled Cost Of Revenue", "Cost Of Revenue"])
    return pd.concat([costs, income])


class FakeTicker:
    """Enough of ``yf.Ticker`` for the financials and reflexivity code paths."""

    def __init__(
        self, symbol, *, empty=False, info=None, history_days=252, drift=0.002, operating_revenue=False
    ):
        self.symbol = symbol
        income, balance, cashflow = statements()
        if operating_revenue:
            income = operating_revenue_layout(income)
        blank = pd.DataFrame()
        self.financials = blank if empty else income
        self.income_stmt = blank if empty else income
        self.balance_sheet = blank if empty else balance
        self.cashflow = blank if empty else cashflow
        self.info = (
            info if info is not None else {"trailingPE": 62.0, "earningsGrowth": 0.15, "pegRatio": 3.4}
        )
        self._history_days = history_days
        self._drift = drift

    def history(self, period="1y"):
        if not self._history_days:
            return pd.DataFrame()
        index = pd.bdate_range("2025-01-02", periods=self._history_days)
        close = 100 * np.cumprod(np.full(self._history_days, 1 + self._drift))
        return pd.DataFrame({"Close": close}, index=index)
