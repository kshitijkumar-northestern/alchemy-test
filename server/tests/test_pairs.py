"""Pairs-trading backtest: the professor's model, exact results pinned by snapshot, plus every error path."""

import numpy as np
import pandas as pd
import pytest
import yfinance
from fastapi import HTTPException
from statsmodels.tsa.stattools import coint

from app.market import pairs_model, stats
from app.market import prices as prices_module
from app.schemas import PairsRequest
from app.services import gemini, pairs

from .market_fakes import price_frame

REQ = {"stock1": "spy", "stock2": "iwm", "start_date": "2025-01-01", "end_date": "2025-12-31"}

# The professor's reference: GC=F is X (stock B), BTC-USD is y (stock A), over 2025.
REFERENCE = {"stock1": "BTC-USD", "stock2": "GC=F", "start_date": "2025-01-01", "end_date": "2025-12-31"}


@pytest.fixture(autouse=True)
def no_ai_note(monkeypatch):
    def unavailable(*args, **kwargs):
        raise RuntimeError("no Gemini in tests")

    monkeypatch.setattr(gemini, "generate_text", unavailable)


@pytest.fixture
def prices(monkeypatch):
    calls = []

    def download(symbols, **kwargs):
        calls.append((symbols, kwargs))
        return price_frame()

    monkeypatch.setattr(yfinance, "download", download)
    return calls


def by_date(rows, date):
    (row,) = [r for r in rows if r["date"] == date]
    return row


# The notebook's printed results, on the same Yahoo Finance prices.


def test_reproduces_the_professors_reference_backtest(recorded):
    result = pairs.run_backtest(PairsRequest(**REFERENCE))
    # The notebook prints "Hedge ratio (beta): 3.525853845458681"
    # and "Final Strategy Return: -0.0684489330615019".
    assert result["hedgeRatio"] == pytest.approx(3.525853845458681, rel=1e-9)
    assert result["cumulativeReturn"] == pytest.approx(-0.0684489330615019, rel=1e-9)
    assert (result["entryZ"], result["exitZ"]) == (1.2, 0.1)


@pytest.mark.parametrize(
    "date, spread, position, portfolio_value",
    [
        # Rows of the notebook's last-30-days table, to its 6 printed decimals.
        ("2025-11-17", -11940.662270, 0, 1.241183),
        # Long from this close, but today's return still belongs to yesterday's flat book.
        ("2025-11-20", -17351.513952, 1, 1.241183),
        ("2025-11-21", -18961.479039, 1, 1.198083),
        ("2025-12-02", -13200.165874, 1, 1.130746),
        ("2025-12-15", -18533.946806, 1, 0.969323),
    ],
)
def test_matches_the_notebooks_daily_table(recorded, date, spread, position, portfolio_value):
    result = pairs.run_backtest(PairsRequest(**REFERENCE))
    assert by_date(result["spreadSeries"], date)["spread"] == pytest.approx(spread, abs=5e-7)
    day = by_date(result["pnlSeries"], date)
    assert day["position"] == position
    assert day["cumulativeReturn"] == pytest.approx(portfolio_value - 1, abs=5e-7)


def test_cointegration_matches_the_notebook(recorded):
    # Notebook's "Gold vs Bitcoin" test: coint(gold, bitcoin) on raw closes, 2025-09-01 to 2025-12-31.
    req = PairsRequest(stock1="GC=F", stock2="BTC-USD", start_date="2025-09-01", end_date="2025-12-31")
    result = pairs.run_backtest(req)
    assert result["cointegrationTestStatistic"] == pytest.approx(-2.6239952689666306, rel=1e-9)
    assert result["cointegrationPValue"] == pytest.approx(0.22809588356702604, rel=1e-9)
    assert result["cointegrationInterpretation"] == "Not cointegrated (p >= 0.05)"


# The model, step by step.


def test_spread_is_the_ols_residual_with_an_intercept():
    x = pd.Series([10.0, 11.0, 13.0, 12.0, 15.0, 14.0])
    y = 5 + 2 * x + pd.Series([0.3, -0.2, 0.1, -0.4, 0.5, -0.3])
    beta, spread = stats.hedge(y, x)
    slope, intercept = np.polyfit(x, y, 1)
    assert beta == pytest.approx(slope, rel=1e-12)
    assert spread.to_list() == pytest.approx((y - intercept - slope * x).to_list(), abs=1e-12)
    assert spread.mean() == pytest.approx(0, abs=1e-12)


@pytest.mark.filterwarnings("ignore:The design matrix is rank-deficient")  # expected: x is the constant
def test_a_flat_hedge_leg_still_gets_a_constant():
    # statsmodels' add_constant skips the intercept when X is already constant; the model must not.
    y, x = pd.Series([1.0, 2.0, 4.0, 3.0]), pd.Series([7.0, 7.0, 7.0, 7.0])
    beta, spread = stats.hedge(y, x)
    assert np.isfinite(beta)
    assert spread.mean() == pytest.approx(0, abs=1e-12)


def test_positions_follow_the_professors_rules():
    # Mean 0 and std 1, so the spread reads in sigmas. (spread, position at that close):
    steps = [
        (0.0, 0),  # starts flat
        (1.3, -1),  # short above +1.2
        (0.5, -1),  # hold between the exit and entry bands
        (-1.3, 1),  # long below -1.2, straight from short
        (-0.5, 1),
        (0.05, 0),  # exit inside +/-0.1
        (-1.25, 1),
        (1.21, -1),  # flips straight across again
        (0.1, -1),  # 0.1 is not inside 0.1: hold
        (0.099, 0),
        (1.2, 0),  # the entry edges are strict
        (-1.2, 0),
    ]
    spread = pd.Series([s for s, _ in steps])
    assert pairs_model.positions(spread, mean=0.0, std=1.0).to_list() == [p for _, p in steps]


def test_positions_measure_the_spread_from_its_mean():
    spread = pd.Series([0.0, 1.3, 0.5, -1.3, -0.5, 0.05, 2.0, 0.03])
    shifted = spread * 2.5 + 100
    expected = pairs_model.positions(spread, mean=0.0, std=1.0).to_list()
    assert pairs_model.positions(shifted, mean=100.0, std=2.5).to_list() == expected


def test_a_perfect_fit_leaves_nothing_to_trade():
    # y is exactly 3x + 5, so the spread's std is float noise; the bands must not trade on it.
    x = pd.Series(np.linspace(10, 20, 60))
    bt = pairs_model.backtest(3 * x + 5, x)
    assert (bt.trades, bt.final_return) == (0, 0.0)
    assert bt.position.eq(0).all() and bt.z.isna().all()


def test_each_days_return_is_earned_by_yesterdays_position():
    y = pd.Series([100.0, 110.0, 99.0, 99.0])  # +10%, -10%, 0%
    x = pd.Series([50.0, 50.0, 55.0, 55.0])  # 0%, +10%, 0%
    position = pd.Series([0, -1, -1, 0])  # short from day 1's close, flat at day 3's close
    returns = pairs_model.strategy_returns(position, y, x, beta=2.0)
    assert np.isnan(returns.iloc[0])
    # Day 1's +10% happened before the short was opened; day 2 earns -1 * (-10% - 2 * 10%) = +30%.
    assert returns.iloc[1:].to_list() == pytest.approx([0.0, 0.3, 0.0], abs=1e-12)


def test_trades_count_entries_and_flips():
    assert pairs_model.count_trades(pd.Series([0, -1, -1, 1, 1, 0, 0, -1, -1])) == 3
    assert pairs_model.count_trades(pd.Series([1, 1, 0])) == 1  # a position taken on the first day counts
    assert pairs_model.count_trades(pd.Series([0, 0, 0])) == 0


# The endpoint.


def test_backtest_results_are_unchanged(prices, snapshot):
    result = pairs.run_backtest(PairsRequest(**REQ))
    snapshot("pairs_backtest", result)
    assert result["symbols"] == {"A": "SPY", "B": "IWM"}
    assert "sorosInsight" not in result
    ((symbols, kwargs),) = prices
    assert symbols == ["SPY", "IWM"]
    assert (kwargs["start"], kwargs["end"]) == (pd.Timestamp("2025-01-01"), pd.Timestamp("2025-12-31"))


def test_cointegration_test_is_optional(prices, monkeypatch):
    calls = []
    monkeypatch.setattr(pairs, "cointegration", lambda a, b: calls.append((a, b)) or (-3.5, 0.01))

    skipped = pairs.run_backtest(PairsRequest(**REQ, run_cointegration=False))
    assert calls == []
    assert (skipped["cointegrationPValue"], skipped["cointegrationTestStatistic"]) == (None, None)
    assert skipped["cointegrationInterpretation"] == "Cointegration test not run"

    tested = pairs.run_backtest(PairsRequest(**REQ))
    assert len(calls) == 1
    assert (tested["cointegrationPValue"], tested["cointegrationTestStatistic"]) == (0.01, -3.5)
    assert tested["cointegrationInterpretation"] == "Cointegrated (p < 0.05)"
    # Skipping the test changes nothing about the backtest itself.
    assert skipped["cumulativeReturn"] == tested["cumulativeReturn"]
    assert skipped["pnlSeries"] == tested["pnlSeries"]


def test_charts_cover_the_whole_window(monkeypatch):
    monkeypatch.setattr(yfinance, "download", lambda *a, **k: price_frame(days=400))
    result = pairs.run_backtest(PairsRequest(**REQ))
    assert result["tradingDays"] == 400
    assert len(result["spreadSeries"]) == len(result["zHistory"]) == len(result["priceSeries"]) == 400
    assert len(result["pnlSeries"]) == 399  # returns start on the second day
    assert result["pnlSeries"][-1]["cumulativeReturn"] == result["cumulativeReturn"]


def test_ai_note_is_attached_when_gemini_answers(prices, monkeypatch):
    seen = {}

    def note(prompt, timeout_s):
        seen.update(prompt=prompt, timeout_s=timeout_s)
        return "- Bullet one"

    monkeypatch.setattr(gemini, "generate_text", note)
    result = pairs.run_backtest(PairsRequest(**REQ))
    assert result["sorosInsight"] == "- Bullet one"
    assert seen["timeout_s"] == pairs.INSIGHT_TIMEOUT_S
    assert "SPY vs IWM" in seen["prompt"] and "2025-01-01 to 2025-12-31" in seen["prompt"]
    assert f"cumulative return {result['cumulativeReturn']:+.2%}" in seen["prompt"]


def test_ai_note_never_says_none_for_the_return(prices, monkeypatch):
    seen = {}
    monkeypatch.setattr(gemini, "generate_text", lambda prompt, timeout_s: seen.update(prompt=prompt) or "ok")
    monkeypatch.setattr(pairs, "to_float", lambda v: None)
    pairs.run_backtest(PairsRequest(**REQ))
    assert "cumulative return unavailable" in seen["prompt"] and "None" not in seen["prompt"]


def failing_test(a, b):
    raise ValueError("degenerate series")


@pytest.mark.parametrize(
    "run_cointegration, coint_fn, note",
    [
        (False, None, "cointegration test not run"),
        (True, failing_test, "cointegration test unavailable"),
    ],
)
def test_ai_note_says_why_there_is_no_p_value(prices, monkeypatch, run_cointegration, coint_fn, note):
    seen = {}
    monkeypatch.setattr(gemini, "generate_text", lambda prompt, timeout_s: seen.update(prompt=prompt) or "ok")
    if coint_fn:
        monkeypatch.setattr(pairs, "cointegration", coint_fn)
    result = pairs.run_backtest(PairsRequest(**REQ, run_cointegration=run_cointegration))
    assert note in seen["prompt"] and "None" not in seen["prompt"]
    assert result["cointegrationInterpretation"].lower() == note


def test_a_failed_cointegration_test_is_logged(prices, monkeypatch, caplog):
    monkeypatch.setattr(pairs, "cointegration", failing_test)
    result = pairs.run_backtest(PairsRequest(**REQ))
    assert result["cointegrationPValue"] is None
    assert "Cointegration test skipped: degenerate series" in caplog.text


def test_cointegration_aligns_its_inputs():
    rng = np.random.default_rng(3)
    a = pd.Series(100 + np.cumsum(rng.normal(0, 1, 60)), index=pd.bdate_range("2025-01-02", periods=60))
    b = (a * 2 + rng.normal(0, 1, 60)).iloc[5:]  # starts later, with a gap
    b.iloc[3] = np.nan
    keep = b.index.drop(b.index[3])  # the dates both have a price for
    expected = coint(a.loc[keep], b.loc[keep])[:2]
    assert stats.cointegration(a, b) == pytest.approx(expected)


def test_reversed_dates_fall_back_to_a_year(prices):
    result = pairs.run_backtest(PairsRequest(**{**REQ, "start_date": "2025-12-31", "end_date": "2025-06-30"}))
    assert result["dateRange"] == {"start": "2024-06-30", "end": "2025-06-30"}


TODAY = pd.Timestamp("2026-12-09")


@pytest.mark.parametrize(
    "start_date, end_date, window",
    [
        ("2025-01-01", "2025-12-31", ("2025-01-01", "2025-12-31")),
        ("2025-03-01", None, ("2025-03-01", "2026-12-09")),  # a start alone runs to today
        (None, "2025-06-30", ("2024-06-30", "2025-06-30")),  # an end alone gets the 365 days before it
        (None, None, ("2025-12-09", "2026-12-09")),  # neither: the last 365 days
        ("2025-12-31", "2025-06-30", ("2024-06-30", "2025-06-30")),  # reversed: the 365 days before the end
        ("2026-01-01", "2027-06-30", ("2026-01-01", "2026-12-09")),  # the end never passes today
    ],
)
def test_backtest_window(start_date, end_date, window):
    start, end = prices_module.backtest_window(start_date, end_date, today=TODAY)
    assert (str(start.date()), str(end.date())) == window


def test_backtest_window_rejects_a_bad_date():
    with pytest.raises(ValueError):
        prices_module.backtest_window("not-a-date", None, today=TODAY)


@pytest.mark.parametrize(
    "download, status, detail",
    [
        (lambda *a, **k: pd.DataFrame(), 429, "Price data unavailable, retry shortly."),
        (lambda *a, **k: price_frame(symbols=("SPY", "QQQ")), 404, "No data for IWM."),
        (lambda *a, **k: price_frame(days=20), 404, "Need 30+ overlapping trading days."),
    ],
)
def test_data_problems_become_clear_errors(monkeypatch, download, status, detail):
    monkeypatch.setattr(yfinance, "download", download)
    with pytest.raises(HTTPException) as exc:
        pairs.run_backtest(PairsRequest(**REQ))
    assert (exc.value.status_code, exc.value.detail) == (status, detail)


@pytest.mark.parametrize(
    "error, status, detail",
    [
        (RuntimeError("Too Many Requests. Rate limited."), 429, "Rate limited, retry shortly."),
        (RuntimeError("socket closed"), 500, "Download failed: socket closed"),
    ],
)
def test_download_failures_become_clear_errors(monkeypatch, error, status, detail):
    def boom(*a, **k):
        raise error

    monkeypatch.setattr(yfinance, "download", boom)
    with pytest.raises(HTTPException) as exc:
        pairs.run_backtest(PairsRequest(**REQ))
    assert (exc.value.status_code, exc.value.detail) == (status, detail)


@pytest.mark.parametrize(
    "body, status",
    [
        ({**REQ, "start_date": "not-a-date"}, 400),
        ({**REQ, "stock1": "  "}, 400),
        ({**REQ, "run_cointegration": "maybe"}, 422),
    ],
)
def test_bad_input_is_rejected(client, prices, body, status):
    assert client.post("/api/pairs", json=body).status_code == status


@pytest.mark.parametrize("stock2", ["SPY", " spy "])
def test_the_same_symbol_twice_is_rejected(prices, stock2):
    with pytest.raises(HTTPException) as exc:
        pairs.run_backtest(PairsRequest(**{**REQ, "stock2": stock2}))
    assert (exc.value.status_code, exc.value.detail) == (400, "Pick two different symbols.")
    assert prices == []  # rejected before any market data is fetched


def test_the_old_tuning_fields_are_ignored(client, prices):
    # A browser still holding the previous page sends these; the model's thresholds are fixed.
    r = client.post("/api/pairs", json={**REQ, "z_threshold": 2.0, "exit_z": 0.5, "rolling_window": 20})
    assert r.status_code == 200, r.text
    assert (r.json()["entryZ"], r.json()["exitZ"]) == (1.2, 0.1)
    assert "rollingWindow" not in r.json()
