"""Slow, blocking work (market data, file IO) must not stall unrelated requests."""

import asyncio
import time

import httpx
import pytest

from app.main import create_app
from app.services import financials, pairs

from .conftest import BROWSER_HEADERS

SLOW_S = 0.8


@pytest.fixture
def anyio_backend():
    return "asyncio"


async def _health_latency_while(path, method="GET", json=None):
    """Return (/health latency, slow response) for a health check made while `path` is in flight."""
    transport = httpx.ASGITransport(app=create_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://test", headers=BROWSER_HEADERS) as c:
        # Time from launching the slow request. If its handler blocks the event loop, even this
        # short sleep can't resume until the slow work finishes, and the health check waits too.
        started = time.perf_counter()
        slow = asyncio.create_task(c.request(method, path, json=json))
        await asyncio.sleep(0.05)
        health = await c.get("/health")
        latency = time.perf_counter() - started
        in_flight = not slow.done()
        resp = await slow
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    # Without these the latency check proves nothing: a request rejected early (security
    # middleware, validation, wrong path) returns at once and never reaches the slow handler.
    assert resp.status_code == 200, resp.text
    assert in_flight, "the slow request finished before /health answered"
    return latency, resp


@pytest.mark.anyio
async def test_slow_financials_lookup_does_not_block_health(monkeypatch, fake_kb):
    monkeypatch.setattr(financials, "get_financials", lambda symbol: time.sleep(SLOW_S) or {"symbol": symbol})
    latency, resp = await _health_latency_while("/api/financials/AAPL")
    assert latency < SLOW_S / 2
    assert resp.json() == {"symbol": "AAPL"}


@pytest.mark.anyio
async def test_slow_backtest_does_not_block_health(monkeypatch, fake_kb):
    monkeypatch.setattr(
        pairs, "run_backtest", lambda req: time.sleep(SLOW_S) or {"pair": [req.stock1, req.stock2]}
    )
    latency, resp = await _health_latency_while(
        "/api/pairs", method="POST", json={"stock1": "SPY", "stock2": "IWM"}
    )
    assert latency < SLOW_S / 2
    assert resp.json() == {"pair": ["SPY", "IWM"]}


@pytest.mark.anyio
async def test_slow_retrieval_does_not_block_health(monkeypatch, fake_kb):
    from app.services import gemini

    queries = []

    def slow_rag(query):
        queries.append(query)
        time.sleep(SLOW_S)
        return fake_kb.result

    monkeypatch.setattr(fake_kb, "build_rag_request", slow_rag)
    monkeypatch.setattr(gemini, "chat_with_skills", lambda prompt, history, model=None: ("ok", []))
    latency, resp = await _health_latency_while(
        "/api/rag", method="POST", json={"message": "What is reflexivity?"}
    )
    assert latency < SLOW_S / 2
    assert queries == ["What is reflexivity?"]
    assert resp.json()["reply"] == "ok"
