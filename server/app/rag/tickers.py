"""Stock-ticker detection in free-text questions."""

import re

KNOWN_TICKERS = frozenset(
    {
        "AAPL",
        "MSFT",
        "NVDA",
        "GOOG",
        "GOOGL",
        "AMZN",
        "META",
        "TSLA",
        "NFLX",
        "AMD",
        "INTC",
        "IBM",
        "ORCL",
        "CRM",
        "PYPL",
        "UBER",
        "COIN",
        "JPM",
        "BAC",
        "WFC",
        "GS",
        "BRK.A",
        "BRK.B",
        "CVX",
        "XOM",
        "OXY",
        "T",
        "V",
        "VZ",
        "SPY",
        "QQQ",
        "IWM",
        "MA",
        "DIS",
        "PEP",
        "KO",
        "COST",
        "HD",
        "MCD",
        "NKE",
        "SBUX",
    }
)

# Tickers that are also everyday English words: in lowercase they're almost always the word.
EVERYDAY_WORDS = frozenset({"COST", "COIN", "META", "DIS", "PEP", "UBER", "SPY"})

# An optional $ cashtag, then a 1-5 letter word with an optional class suffix (BRK.B).
_TOKEN = re.compile(r"(\$?)\b([A-Za-z]{1,5}(?:\.[A-Za-z])?)\b")

_APOSTROPHES = "'\u2019"  # straight and curly
_HYPHEN = "-"


def _part_of_a_word(text: str, start: int, end: int) -> bool:
    """Whether text[start:end] is a fragment of a longer word rather than a word of its own.

    After an apostrophe inside a word it's a contraction or possessive ending (the T of
    DON'T); an opening quote ('NVDA') doesn't count. A single letter joined by a hyphen is
    part of a compound (T-bills, V-shaped); longer tickers next to a hyphen still count, so
    "KO-PEP pair" finds KO.
    """
    before = text[start - 1] if start else ""
    after = text[end] if end < len(text) else ""
    if start >= 2 and before in _APOSTROPHES and text[start - 2].isalpha():
        return True
    return end - start == 1 and _HYPHEN in (before, after)


def extract_ticker(text: str | None) -> str | None:
    """The first known ticker in ``text``, or None.

    A cashtag ($tsla) always counts. A word typed in capitals counts unless it's part of a
    longer word (the T in DON'T or T-bills). A lowercase word counts only if it has 3+
    letters and isn't an everyday word, so "don't" never becomes T (AT&T) and "the cost of
    carry" never becomes COST.
    """
    if not text:
        return None
    for match in _TOKEN.finditer(text):
        cashtag, word = match.groups()
        symbol = word.upper()
        if symbol not in KNOWN_TICKERS:
            continue
        if cashtag:
            return symbol
        if _part_of_a_word(text, *match.span(2)):
            continue
        if word == symbol or (len(symbol) >= 3 and symbol not in EVERYDAY_WORDS):
            return symbol
    return None
