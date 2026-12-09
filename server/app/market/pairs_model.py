"""The professor's pairs-trading model from the assignment notebook, shared by the Pairs page and chat.

y is the first leg and X the second, the hedge. One OLS of y on a constant and X over the whole
window gives the hedge ratio, and its residual is the spread. Trades open beyond the spread's
mean +/- 1.2 std, close once it is back within 0.1 std of the mean, and can flip straight from
short to long. Each day's return is earned by the position held at the previous close, and the
P&L compounds daily: strategy_return = position.shift(1) * (ret_y - beta * ret_X).
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from .stats import hedge

ENTRY_SIGMA = 1.2  # trades open when the spread is beyond mean +/- 1.2 std
EXIT_SIGMA = 0.1  # and close once it is within 0.1 std of the mean
# A spread whose std is below this share of y's price level is float noise from a (near-)perfect fit.
FLAT_SPREAD = 1e-9

# The rules in one sentence, for Gemini (the chat tool's declaration and its results).
DESCRIPTION = (
    f"OLS of the first ticker (y) on a constant and the second (X) over the window, spread = the "
    f"residual; short the spread above its mean + {ENTRY_SIGMA} std, long it below mean - {ENTRY_SIGMA} "
    f"std, flat once within {EXIT_SIGMA} std of the mean, and a position can flip straight from short "
    f"to long; each day's return goes to the position held at the previous close"
)


def positions(spread: pd.Series, mean: float, std: float) -> pd.Series:
    """Position at each close: -1 short the spread, +1 long it, 0 flat.

    Short above mean + ENTRY_SIGMA * std, long below mean - ENTRY_SIGMA * std, flat once the
    spread is within EXIT_SIGMA * std of the mean; in between, the last position is held.
    """
    upper, lower = mean + ENTRY_SIGMA * std, mean - ENTRY_SIGMA * std
    position, out = 0, []
    for value in spread:
        if value > upper:
            position = -1  # short the spread: short y, long X
        elif value < lower:
            position = 1  # long the spread: long y, short X
        elif abs(value - mean) < EXIT_SIGMA * std:
            position = 0
        out.append(position)
    return pd.Series(out, index=spread.index)


def strategy_returns(position: pd.Series, y: pd.Series, x: pd.Series, beta: float) -> pd.Series:
    """Daily hedged return, earned by the position held at the previous close (NaN on the first day)."""
    return position.shift(1) * (y.pct_change() - beta * x.pct_change())


def count_trades(position: pd.Series) -> int:
    """Positions opened: entries from flat plus direct flips between short and long."""
    opened = (position != position.shift(fill_value=0)) & (position != 0)
    return int(opened.sum())


@dataclass(frozen=True)
class Backtest:
    beta: float
    spread: pd.Series
    mean: float
    std: float
    upper: float  # entry band edges
    lower: float
    z: pd.Series  # the spread in standard deviations from its mean
    position: pd.Series
    cumulative: pd.Series  # portfolio value, starting from 1; NaN on the first day
    final_return: float
    trades: int


def backtest(y: pd.Series, x: pd.Series) -> Backtest:
    """Run the model on two aligned price series.

    When the fit is (near-)perfect the spread has no width, only float noise, so the model stays
    flat rather than trading on rounding. Real pairs never come close to that.
    """
    beta, spread = hedge(y, x)
    mean, std = float(spread.mean()), float(spread.std())
    if std > FLAT_SPREAD * float(y.abs().mean()):
        z, position = (spread - mean) / std, positions(spread, mean, std)
    else:
        z, position = pd.Series(np.nan, index=spread.index), pd.Series(0, index=spread.index)
    cumulative = (1 + strategy_returns(position, y, x, beta)).cumprod()
    return Backtest(
        beta=beta,
        spread=spread,
        mean=mean,
        std=std,
        upper=mean + ENTRY_SIGMA * std,
        lower=mean - ENTRY_SIGMA * std,
        z=z,
        position=position,
        cumulative=cumulative,
        final_return=float(cumulative.iloc[-1] - 1),
        trades=count_trades(position),
    )
