import pytest

from app.rag.tickers import extract_ticker


@pytest.mark.parametrize(
    "text, expected",
    [
        ("Is NVDA overvalued?", "NVDA"),
        ("is nvda overvalued?", "NVDA"),  # multi-letter tickers match in any case
        ("Compare SPY and IWM", "SPY"),  # first match wins
        ("What would Soros think of T?", "T"),  # short tickers match when typed in capitals
        ("Should I look at KO or PEP", "KO"),
        ("How is $tsla doing", "TSLA"),
        ("COST keeps beating estimates", "COST"),
        ("What about $cost?", "COST"),
        ("Value BRK.B the Soros way", "BRK.B"),
        ("BRK.B", "BRK.B"),
        ("Backtest the KO-PEP pair", "KO"),  # multi-letter tickers next to a hyphen still count
        ("What drove AAPL's earnings?", "AAPL"),  # a possessive doesn't hide the ticker
        ("What drove AAPL’s earnings?", "AAPL"),
        ("Is 'NVDA' overvalued?", "NVDA"),  # a quote mark is not an apostrophe inside a word
        ("What about AT&T's dividend?", "T"),
        ("SPY", "SPY"),
        ("How is $spy doing", "SPY"),
        ("", None),
        (None, None),
    ],
)
def test_finds_tickers(text, expected):
    assert extract_ticker(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "Why don't markets correct faster?",  # "don't" must not become T (AT&T)
        "Explain it as a story, v simple",  # v must not become V (Visa)
        "What does the ma crossover mean",  # lowercase ma must not become MA
        "Is it a bubble? ko",  # one- and two-letter words only count in capitals
        "What is the FED doing?",  # common acronyms are not tickers
        "Tell me about GDP and the USA",
        "What does the cost of carry mean for a trade?",  # everyday words stay words
        "Is meta-analysis useful for markets?",
        "Should a coin flip decide position size?",
        "Are T-bills safer than stocks?",  # one letter joined by a hyphen is a word part
        "Was 2009 a V-shaped recovery?",
        "I DON'T get it",  # the T after an apostrophe is a contraction, even in capitals
        "I DON’T get it",
        "Did Soros spy on the Bank of England?",  # lowercase spy is the verb
    ],
)
def test_ignores_ordinary_words(text):
    assert extract_ticker(text) is None
