"""Pairs-trading backtest: exact results pinned by snapshot, plus every error path."""

import pandas as pd
import pytest
import yfinance
from fastapi import HTTPException
from pydantic import ValidationError

from app.schemas import PairsRequest
from app.services import gemini, pairs

from .market_fakes import price_frame

REQ = {"stock1": "spy", "stock2": "iwm", "start_date": "2025-01-01", "end_date": "2025-12-31"}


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


def test_backtest_results_are_unchanged(prices, snapshot):
    result = pairs.run_backtest(PairsRequest(**REQ))
    snapshot("pairs_backtest", result)
    assert result["symbols"] == {"A": "SPY", "B": "IWM"}
    assert "sorosInsight" not in result
    ((symbols, kwargs),) = prices
    assert symbols == ["SPY", "IWM"]
    assert (kwargs["start"], kwargs["end"]) == (pd.Timestamp("2025-01-01"), pd.Timestamp("2025-12-31"))


def test_custom_thresholds_change_the_trades(prices, snapshot):
    result = pairs.run_backtest(PairsRequest(**REQ, z_threshold=2.0, exit_z=0.5, rolling_window=20))
    snapshot("pairs_backtest_custom", result)
    assert (result["entryZ"], result["exitZ"], result["rollingWindow"]) == (2.0, 0.5, 20)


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


def test_reversed_dates_fall_back_to_a_year(prices):
    result = pairs.run_backtest(PairsRequest(**{**REQ, "start_date": "2025-12-31", "end_date": "2025-06-30"}))
    assert result["dateRange"] == {"start": "2024-06-30", "end": "2025-06-30"}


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
    ],
)
def test_bad_input_is_rejected(client, prices, body, status):
    assert client.post("/api/pairs", json=body).status_code == status


@pytest.mark.parametrize(
    "field, value",
    [
        ("rolling_window", 0),  # a cleared form field arrives as 0
        ("rolling_window", 1),  # the z-score needs at least 2 points
        ("rolling_window", -5),
        ("z_threshold", 0),
        ("z_threshold", -1.0),
        ("exit_z", -0.1),
    ],
)
def test_out_of_range_parameters_are_rejected(client, prices, field, value):
    r = client.post("/api/pairs", json={**REQ, field: value})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["body", field]
    assert prices == []  # rejected before any market data is fetched


@pytest.mark.parametrize("field", ["z_threshold", "exit_z"])
@pytest.mark.parametrize("value", [float("inf"), float("nan")])
def test_non_finite_parameters_are_rejected(field, value):
    with pytest.raises(ValidationError):
        PairsRequest(**REQ, **{field: value})


def test_the_smallest_parameters_still_run(client, prices):
    r = client.post("/api/pairs", json={**REQ, "rolling_window": 2, "z_threshold": 0.01, "exit_z": 0})
    assert r.status_code == 200, r.text
    assert (r.json()["rollingWindow"], r.json()["exitZ"]) == (2, 0)
