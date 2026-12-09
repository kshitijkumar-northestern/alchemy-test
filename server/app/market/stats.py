"""Pairs statistics: hedge ratio and cointegration."""

import pandas as pd
import statsmodels.api as sm
from statsmodels.tsa.stattools import coint


def hedge(y: pd.Series, x: pd.Series) -> tuple[float, pd.Series]:
    """OLS of y on a constant and x: the hedge ratio (beta) and the residual spread."""
    # has_constant="add": by default statsmodels skips the intercept when x itself is flat.
    design = sm.add_constant(x, has_constant="add")
    model = sm.OLS(y, design).fit()
    return float(model.params.iloc[1]), y - model.predict(design)


def cointegration(a: pd.Series, b: pd.Series) -> tuple[float, float]:
    """Engle-Granger test of A on B over raw prices, as in the assignment notebook.

    Runs on the dates both series have a price for. Returns (test statistic, p-value).
    """
    pair = pd.concat([a, b], axis=1, join="inner").dropna()
    stat, p_value, _ = coint(pair.iloc[:, 0], pair.iloc[:, 1])
    return float(stat), float(p_value)
