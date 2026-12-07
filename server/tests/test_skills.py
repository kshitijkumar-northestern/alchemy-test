"""Gemini tools ("skills"): exact outputs pinned, plus validation and error handling."""

import pytest
import yfinance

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
