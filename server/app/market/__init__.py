"""Market data from Yahoo Finance (yfinance) and the statistics built on it."""

import warnings

# yfinance's own pandas usage is noisy with deprecations we can't act on.
for _category in (FutureWarning, DeprecationWarning):
    warnings.filterwarnings("ignore", category=_category, module="yfinance")
