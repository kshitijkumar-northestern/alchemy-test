"""Shared fixtures: an app client with a stand-in knowledge base and throwaway data folders."""

import json
import math
import os
from pathlib import Path

import pytest
import yfinance
from fastapi.testclient import TestClient

from app import config
from app.main import create_app
from app.services import knowledge_base

from .market_fakes import recorded_gold_bitcoin

# The security middleware blocks unknown user agents (bot detection), so tests act as a browser.
BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36"
}


class FakeKnowledgeBase:
    """Stands in for RAGService so API tests don't load the embedding model."""

    def __init__(self, result=None):
        self.result = result or {
            "question": "What is reflexivity?",
            "prompt": "PROMPT",
            "retrieved": [
                {"score": 0.7123, "question": "Q1", "answer": "A1", "label": "Theory"},
                {"score": 0.6, "question": "Q2", "answer": "A2", "label": "Theory"},
                {"score": 0.55, "question": "Q3", "answer": "A3", "label": "Theory"},
                {"score": 0.5, "question": "Q4", "answer": "A4", "label": "Theory"},
            ],
            "ticker": None,
            "error": None,
        }
        self.queries = []

    def build_rag_request(self, query):
        self.queries.append(query)
        return self.result


@pytest.fixture
def data_dirs(tmp_path, monkeypatch):
    history, uploads = tmp_path / "history", tmp_path / "uploads"
    history.mkdir()
    uploads.mkdir()
    monkeypatch.setattr(config, "HISTORY_DIR", history)
    monkeypatch.setattr(config, "UPLOADS_DIR", uploads)
    return history, uploads


@pytest.fixture
def fake_kb(monkeypatch):
    kb = FakeKnowledgeBase()
    monkeypatch.setattr(knowledge_base, "_service", kb)
    monkeypatch.setattr(knowledge_base, "_error", None)
    return kb


@pytest.fixture
def recorded(monkeypatch):
    """yf.download answers with the recorded 2025 GC=F and BTC-USD prices."""

    def download(symbols, start, end, **kwargs):
        return recorded_gold_bitcoin(start, end)

    monkeypatch.setattr(yfinance, "download", download)


@pytest.fixture
def client(data_dirs, fake_kb):
    # Not used as a context manager, so the lifespan (which loads the real model) doesn't run.
    return TestClient(create_app(), headers=BROWSER_HEADERS)


SNAPSHOT_DIR = Path(__file__).parent / "snapshots"

# Float tolerance for snapshot comparison. Linear algebra (OLS hedge ratio, cointegration test)
# runs on whatever BLAS numpy/scipy ship with, so the same code differs in the last few bits
# across platforms: macOS Accelerate vs OpenBLAS (Linux CI) drift by up to ~1.3e-11 relative.
# 1e-9 leaves ~75x headroom for that while still catching any real change in results.
# The absolute floor only matters for values near zero (exact zeros, a z-score crossing zero),
# where float noise from O(100) prices is ~1e-13 and a relative bound alone would be infinite.
SNAPSHOT_REL_TOL = 1e-9
SNAPSHOT_ABS_TOL = 1e-12


def _child_path(path, key):
    if isinstance(key, int):
        return f"{path}[{key}]"
    if key.isidentifier():
        return f"{path}.{key}" if path else key
    return f"{path}[{key!r}]"


def snapshot_mismatch(actual, expected, path=""):
    """Return a description of the first difference between two JSON values, or None if they match.

    Unlike ``==``, JSON types must match exactly: ``True`` is not ``1`` (bool subclasses int)
    and ``2`` is not ``2.0``. Floats match within SNAPSHOT_REL_TOL / SNAPSHOT_ABS_TOL; NaN matches
    only NaN and an infinity only the same infinity (json.dumps writes them as NaN / Infinity).
    """
    where = path or "<root>"
    # type() rather than isinstance(): isinstance(True, int) is True, which is the bug this avoids.
    if type(actual) is not type(expected):
        return (
            f"{where}: {actual!r} != {expected!r} (type {type(actual).__name__} != {type(expected).__name__})"
        )
    if isinstance(actual, dict):
        missing = sorted(expected.keys() - actual.keys())
        extra = sorted(actual.keys() - expected.keys())
        if missing or extra:
            return f"{where}: missing keys {missing}, unexpected keys {extra}"
        for key in sorted(expected):
            diff = snapshot_mismatch(actual[key], expected[key], _child_path(path, key))
            if diff:
                return diff
        return None
    if isinstance(actual, list):
        if len(actual) != len(expected):
            return f"{where}: length {len(actual)} != {len(expected)}"
        for i, (a, e) in enumerate(zip(actual, expected, strict=True)):
            diff = snapshot_mismatch(a, e, _child_path(path, i))
            if diff:
                return diff
        return None
    if isinstance(actual, float):
        if math.isnan(actual) and math.isnan(expected):
            return None
        if math.isclose(actual, expected, rel_tol=SNAPSHOT_REL_TOL, abs_tol=SNAPSHOT_ABS_TOL):
            return None
        return f"{where}: {actual!r} != {expected!r}"
    # str, int, bool, None: exact.
    return None if actual == expected else f"{where}: {actual!r} != {expected!r}"


@pytest.fixture
def snapshot_dir():
    return SNAPSHOT_DIR


@pytest.fixture
def snapshot(snapshot_dir):
    """Compare JSON-able data with tests/snapshots/<name>.json.

    Snapshots pin the output of analysis code so refactors can't change results: types, keys,
    list lengths, strings and ints exactly; floats to SNAPSHOT_REL_TOL (BLAS-level noise only).
    Record or refresh them deliberately with UPDATE_SNAPSHOTS=1.
    """

    def check(name, data):
        path = snapshot_dir / f"{name}.json"
        normalized = json.loads(json.dumps(data, sort_keys=True))
        if os.environ.get("UPDATE_SNAPSHOTS") == "1" or not path.exists():
            path.parent.mkdir(exist_ok=True)
            path.write_text(json.dumps(normalized, indent=2, sort_keys=True) + "\n")
            if os.environ.get("UPDATE_SNAPSHOTS") != "1":
                pytest.fail(f"Snapshot {path.name} was missing and has been recorded; re-run to compare.")
        diff = snapshot_mismatch(normalized, json.loads(path.read_text()))
        if diff:
            pytest.fail(
                f"{path.name} differs at {diff} (actual != snapshot). "
                "If the change is intended, re-record with UPDATE_SNAPSHOTS=1."
            )

    return check
