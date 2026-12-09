"""Gemini tools ("skills"): exact outputs pinned, plus validation and error handling."""

import pandas as pd
import pytest
import yfinance

from app.market.prices import backtest_window
from app.schemas import PairsRequest
from app.services import pairs
from app.skills import SKILL_NAMES, execute_skill

from .market_fakes import FakeTicker, price_frame


@pytest.fixture
def market(monkeypatch):
    def download(symbols, **kwargs):
        if isinstance(symbols, str):
            return price_frame(symbols=(symbols, "_"), multi_index=False)
        return price_frame(symbols=tuple(symbols))

    monkeypatch.setattr(yfinance, "download", download)
    monkeypatch.setattr(yfinance, "Ticker", FakeTicker)


def test_every_declared_tool_has_a_handler():
    assert {
        "get_market_snapshot",
        "analyze_financials",
        "run_pairs_backtest",
        "calculate_position_size",
        "assess_reflexivity",
    } == SKILL_NAMES


def test_market_snapshot(market, snapshot):
    snapshot("skill_market_snapshot", execute_skill("get_market_snapshot", {"ticker": " nvda "}))


def test_analyze_financials(market, snapshot):
    snapshot("skill_analyze_financials", execute_skill("analyze_financials", {"symbol": "aapl"}))


def test_analyze_financials_reads_yahoos_newer_revenue_label(market, monkeypatch):
    # Newer statements say "Operating Revenue" and have no "Total Revenue" row.
    expected = execute_skill("analyze_financials", {"symbol": "aapl"})
    monkeypatch.setattr(yfinance, "Ticker", lambda s: FakeTicker(s, operating_revenue=True))
    assert execute_skill("analyze_financials", {"symbol": "aapl"}) == expected


def test_pairs_backtest(market, snapshot):
    result = execute_skill("run_pairs_backtest", {"ticker1": "spy", "ticker2": "iwm"})
    snapshot("skill_pairs_backtest", result)
    assert result["pair"] == "SPY / IWM" and result["period"] == "1y"


def test_assess_reflexivity(market, snapshot):
    snapshot("skill_assess_reflexivity", execute_skill("assess_reflexivity", {"ticker": "tsla"}))


@pytest.mark.parametrize(
    "info, drift, expected_score, expected_direction",
    [
        (
            {"trailingPE": 62.0, "earningsGrowth": 0.15, "pegRatio": 3.4},
            0.002,
            100,
            "Self-Reinforcing (Bullish Reflexivity)",
        ),
        ({"trailingPE": 9.0, "earningsGrowth": 0.40}, -0.002, 5, "Self-Correcting (Bearish Reflexivity)"),
        ({}, 0.0, 50, "Neutral / Transitional"),
    ],
)
def test_reflexivity_score_bands(monkeypatch, info, drift, expected_score, expected_direction):
    monkeypatch.setattr(yfinance, "Ticker", lambda s: FakeTicker(s, info=info, drift=drift))
    result = execute_skill("assess_reflexivity", {"ticker": "X"})
    assert (result["reflexivity_score"], result["direction"]) == (expected_score, expected_direction)


def test_reflexivity_without_history(monkeypatch):
    monkeypatch.setattr(yfinance, "Ticker", lambda s: FakeTicker(s, history_days=0))
    assert execute_skill("assess_reflexivity", {"ticker": "x"}) == {
        "error": "No price history available for X"
    }


@pytest.mark.parametrize(
    "args, expected",
    [
        (
            {"portfolio_value": 100_000, "conviction": 0.8, "stop_loss_pct": 0.05},
            {
                "kelly_fraction": 0.7,
                "half_kelly_fraction": 0.35,
                "recommended_position_usd": 30000.0,
                "pct_of_portfolio": 30.0,
                "max_loss_if_stopped_usd": 1500.0,
            },
        ),
        (
            {"portfolio_value": 100_000, "conviction": 0.4, "stop_loss_pct": 0.1},
            {
                "kelly_fraction": 0.1,
                "half_kelly_fraction": 0.05,
                "recommended_position_usd": 30000.0,
                "pct_of_portfolio": 30.0,
                "max_loss_if_stopped_usd": 3000.0,
            },
        ),
        (
            {"portfolio_value": 100_000, "conviction": 0.3, "stop_loss_pct": 0.5},
            {
                "kelly_fraction": 0.0,
                "half_kelly_fraction": 0.0,
                "recommended_position_usd": 0.0,
                "pct_of_portfolio": 0.0,
                "max_loss_if_stopped_usd": 0.0,
            },
        ),
        (
            {"portfolio_value": 1000, "conviction": 0.36, "stop_loss_pct": 0.5},
            {
                "kelly_fraction": 0.04,
                "half_kelly_fraction": 0.02,
                "recommended_position_usd": 40.0,
                "pct_of_portfolio": 4.0,
                "max_loss_if_stopped_usd": 20.0,
            },
        ),
    ],
)
def test_position_size(args, expected):
    result = execute_skill("calculate_position_size", args)
    assert {k: result[k] for k in expected} == expected


def test_position_size_clamps_inputs():
    result = execute_skill(
        "calculate_position_size", {"portfolio_value": -5, "conviction": 7, "stop_loss_pct": 0}
    )
    assert (result["portfolio_value_usd"], result["conviction"], result["stop_loss_pct"]) == (
        1.0,
        1.0,
        "0.1%",
    )
    assert result["soros_rationale"].startswith("High conviction")


@pytest.mark.parametrize(
    "conviction, rationale",
    [
        (0.75, "High conviction"),
        (0.74, "Moderate conviction"),
        (0.5, "Moderate conviction"),
        (0.49, "Low conviction"),
    ],
)
def test_position_size_rationale_boundaries(conviction, rationale):
    result = execute_skill(
        "calculate_position_size", {"portfolio_value": 1e5, "conviction": conviction, "stop_loss_pct": 0.1}
    )
    assert result["soros_rationale"].startswith(rationale)


def test_unknown_tool():
    assert execute_skill("launch_rockets", {}) == {"error": "Unknown skill: 'launch_rockets'"}


def test_bad_arguments_return_an_error_instead_of_raising():
    result = execute_skill("calculate_position_size", {"portfolio_value": 1})
    assert result["error"].startswith("Skill 'calculate_position_size' raised:")


def test_financials_without_statements(monkeypatch):
    monkeypatch.setattr(yfinance, "Ticker", lambda s: FakeTicker(s, empty=True))
    assert execute_skill("analyze_financials", {"symbol": "zz"}) == {
        "error": "No financial data found for ZZ"
    }


def test_pairs_with_missing_symbol(monkeypatch):
    monkeypatch.setattr(yfinance, "download", lambda symbols, **k: price_frame(symbols=("SPY", "QQQ")))
    result = execute_skill("run_pairs_backtest", {"ticker1": "SPY", "ticker2": "IWM"})
    assert result == {"error": "No data for one or both symbols: SPY, IWM"}


@pytest.fixture
def no_ai_note(monkeypatch):
    monkeypatch.setattr(pairs, "_insight", lambda *a, **k: None)


def test_pairs_skill_reproduces_the_reference_backtest(recorded):
    result = execute_skill(
        "run_pairs_backtest",
        {"ticker1": "BTC-USD", "ticker2": "GC=F", "start_date": "2025-01-01", "end_date": "2025-12-31"},
    )
    assert result["hedge_ratio"] == 3.5259
    assert result["cumulative_return_pct"] == -6.84
    assert (result["cointegrated"], result["trades"]) == (False, 3)
    assert result["position"] == "long the spread"
    assert result["signal"].startswith("Long the spread: LONG BTC-USD / SHORT GC=F")
    assert result["period"] == "2025-01-01 to 2025-12-31"


POSITION_NAMES = {1: "long the spread", -1: "short the spread", 0: "flat"}


@pytest.mark.parametrize("legs", [("BTC-USD", "GC=F"), ("GC=F", "BTC-USD")])
@pytest.mark.parametrize(
    "window",
    [
        {"start_date": "2025-01-01", "end_date": "2025-12-31"},
        {"start_date": "2025-09-01", "end_date": "2025-12-31"},
        {"start_date": "2025-03-01"},  # to today
        {"end_date": "2025-10-31"},  # the year before
        {"start_date": "2025-12-31", "end_date": "2025-10-31"},  # reversed
    ],
)
def test_chat_and_pairs_page_agree(recorded, no_ai_note, legs, window):
    chat = execute_skill("run_pairs_backtest", {"ticker1": legs[0], "ticker2": legs[1], **window})
    page = pairs.run_backtest(PairsRequest(stock1=legs[0], stock2=legs[1], **window))
    assert chat["hedge_ratio"] == round(page["hedgeRatio"], 4)
    assert chat["cointegration_p_value"] == round(page["cointegrationPValue"], 4)
    assert chat["latest_z_score"] == round(page["latestZScore"], 3)
    assert chat["trades"] == page["trades"]
    assert chat["cumulative_return_pct"] == round(page["cumulativeReturn"] * 100, 2)
    assert chat["position"] == POSITION_NAMES[page["pnlSeries"][-1]["position"]]


@pytest.mark.parametrize(
    "args, sent",
    [
        ({}, "the Pairs page default"),  # no dates and the default period: the page's last-year window
        ({"period": "2y"}, {"period": "2y"}),
        (
            {"start_date": "2024-01-01", "end_date": "2024-12-31"},
            {"start": pd.Timestamp("2024-01-01"), "end": pd.Timestamp("2024-12-31")},
        ),
        (  # an end date alone is used too, with the year before it
            {"end_date": "2024-06-30", "period": "2y"},
            {"start": pd.Timestamp("2023-07-01"), "end": pd.Timestamp("2024-06-30")},
        ),
    ],
)
def test_pairs_skill_downloads_the_requested_window(monkeypatch, args, sent):
    calls = []
    monkeypatch.setattr(yfinance, "download", lambda symbols, **k: calls.append(k) or price_frame())
    execute_skill("run_pairs_backtest", {"ticker1": "spy", "ticker2": "iwm", **args})
    (kwargs,) = calls
    if sent == "the Pairs page default":
        start, end = backtest_window(None, None)
        sent = {"start": start, "end": end}
    assert {k: v for k, v in kwargs.items() if k in ("period", "start", "end")} == sent


def test_pairs_skill_rejects_a_bad_date(market):
    result = execute_skill("run_pairs_backtest", {"ticker1": "spy", "ticker2": "iwm", "start_date": "soon"})
    assert result == {"error": "Invalid date format. Use YYYY-MM-DD."}


@pytest.mark.parametrize("coint_result", [ValueError("degenerate series"), (float("nan"), float("nan"))])
def test_pairs_skill_still_backtests_without_a_cointegration_result(market, monkeypatch, coint_result):
    from app.skills import analysis

    def fake(a, b):
        if isinstance(coint_result, Exception):
            raise coint_result
        return coint_result

    args = {"ticker1": "spy", "ticker2": "iwm"}
    tested = execute_skill("run_pairs_backtest", args)
    monkeypatch.setattr(analysis, "cointegration", fake)
    result = execute_skill("run_pairs_backtest", args)
    assert (result["cointegration_p_value"], result["cointegrated"]) == (None, None)
    assert result["cointegration_note"] == "Cointegration test unavailable"
    # The backtest itself still ran, unchanged.
    for key in ("hedge_ratio", "latest_z_score", "position", "trades", "cumulative_return_pct"):
        assert result[key] == tested[key]


def test_pairs_skill_rejects_the_same_ticker_twice(market):
    result = execute_skill("run_pairs_backtest", {"ticker1": "spy", "ticker2": " SPY "})
    assert result == {"error": "Pick two different ticker symbols"}
