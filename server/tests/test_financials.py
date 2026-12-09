"""Financial statements and Soros-style ratio checks."""

import pytest
import yfinance

from app.services import financials

from .market_fakes import FakeTicker


def test_ratios_and_statements_are_unchanged(monkeypatch, snapshot):
    monkeypatch.setattr(yfinance, "Ticker", FakeTicker)
    result = financials.get_financials("AAPL")
    snapshot("financials_aapl", result)
    assert "demoData" not in result
    assert [r["meets"] for r in result["ratios"]] == [True, True, True, True, True, True, False, True, True]


def test_reads_revenue_from_yahoos_newer_label(monkeypatch):
    # Newer statements say "Operating Revenue" and have no "Total Revenue" row.
    monkeypatch.setattr(yfinance, "Ticker", FakeTicker)
    expected = financials.get_financials("AAPL")["ratios"]
    monkeypatch.setattr(yfinance, "Ticker", lambda s: FakeTicker(s, operating_revenue=True))
    assert financials.get_financials("AAPL")["ratios"] == expected


def test_empty_statements_serve_demo_data(monkeypatch):
    monkeypatch.setattr(yfinance, "Ticker", lambda s: FakeTicker(s, empty=True))
    result = financials.get_financials("ZZZZ")
    assert result["demoData"] is True and result["symbol"] == "ZZZZ"


def test_lookup_errors_serve_demo_data(monkeypatch):
    def broken(symbol):
        raise RuntimeError("yahoo is down")

    monkeypatch.setattr(yfinance, "Ticker", broken)
    assert financials.get_financials("AAPL")["demoData"] is True


def test_endpoint_uppercases_the_symbol(client, monkeypatch):
    monkeypatch.setattr(yfinance, "Ticker", FakeTicker)
    r = client.get("/api/financials/aapl")
    assert r.status_code == 200 and r.json()["symbol"] == "AAPL"


@pytest.mark.parametrize("symbol", ["%20%20"])
def test_blank_symbol_is_rejected(client, symbol):
    r = client.get(f"/api/financials/{symbol}")
    assert (r.status_code, r.json()["detail"]) == (400, "Symbol required.")
