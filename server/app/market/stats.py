"""Pairs statistics: hedge ratio and cointegration."""

import numpy as np
import pandas as pd
from statsmodels.tsa.stattools import coint


def hedge_ratio(a: pd.Series, b: pd.Series) -> float:
    """OLS slope of A on B: units of B that hedge one unit of A."""
    return float(np.polyfit(b.values, a.values, 1)[0])


def cointegration(a: pd.Series, b: pd.Series) -> tuple[float, float]:
    """Engle-Granger test on log prices. Returns (test statistic, p-value)."""
    log_a = np.log(a.replace(0, np.nan)).dropna()
    log_b = np.log(b.replace(0, np.nan)).dropna()
    common = log_a.index.intersection(log_b.index)
    stat, p_value, _ = coint(log_a.loc[common], log_b.loc[common], trend="c")
    return float(stat), float(p_value)
