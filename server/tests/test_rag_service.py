"""Retrieval over a tiny corpus with the real embedding model (marked slow)."""

import pandas as pd
import pytest
import yfinance

from app.rag.service import SYSTEM_INSTRUCTIONS, RAGConfig, RAGService

from .market_fakes import price_frame

pytestmark = pytest.mark.slow

ROWS = {
    "Questions": [
        "What is reflexivity in George Soros's theory?",
        "How did Soros break the Bank of England in 1992?",
        "What is Soros's approach to risk management?",
        "How did Karl Popper influence Soros?",
    ],
    "Answers": [
        "Reflexivity is a two-way feedback loop between perception and reality.",
        "He shorted the pound before Black Wednesday.",
        "Survive first, then make money; cut losses quickly.",
        "Popper's fallibilism shaped his view that markets are always wrong.",
    ],
    "labels": ["Theory", "Trades", "Risk Management", "Personal Life"],
}


@pytest.fixture(scope="module")
def corpus(tmp_path_factory):
    path = tmp_path_factory.mktemp("corpus") / "qa.xlsx"
    pd.DataFrame(ROWS).to_excel(path, index=False)
    return path


@pytest.fixture(scope="module")
def service(corpus):
    return RAGService(RAGConfig(data_path=corpus, top_k=2))


def test_retrieves_the_closest_entries(service):
    items = service.retrieve("Explain reflexivity")
    assert [i["label"] for i in items][0] == "Theory"
    assert len(items) == 2
    assert items[0]["score"] > items[1]["score"] > 0
    assert set(items[0]) == {"score", "question", "answer", "label"}


def test_builds_a_grounded_prompt(service, monkeypatch):
    monkeypatch.setattr(yfinance, "download", lambda *a, **k: pytest.fail("no ticker, no market data"))
    result = service.build_rag_request("  What is reflexivity?  ")
    assert (
        result["question"] == "What is reflexivity?" and result["error"] is None and result["ticker"] is None
    )
    prompt = result["prompt"]
    assert prompt.startswith(SYSTEM_INSTRUCTIONS)
    assert "[CONTEXT - SOROS Q&A]\nQ: What is reflexivity in George Soros's theory?" in prompt
    assert "No specific ticker detected." in prompt
    assert prompt.rstrip().endswith("educational, and readable.")
    assert "[USER QUESTION]\nWhat is reflexivity?" in prompt


def test_ticker_questions_include_a_market_snapshot(service, monkeypatch):
    monkeypatch.setattr(
        yfinance, "download", lambda ticker, **k: price_frame(symbols=(ticker, "_"), multi_index=False)
    )
    result = service.build_rag_request("How would Soros manage risk in NVDA?")
    assert result["ticker"] == "NVDA"
    assert "[CONTEXT - MARKET SNAPSHOT]\nTicker: NVDA\nLatest close:" in result["prompt"]


def test_unrelated_questions_are_a_miss(service):
    result = service.build_rag_request("Best pizza dough hydration?")
    assert result["retrieved"] == [] and result["prompt"] == ""
    assert result["error"].startswith("This topic isn't covered in the Soros knowledge base.")


def test_empty_questions_are_a_miss(service):
    assert service.build_rag_request("   ")["error"] == "Empty question."
    assert service.retrieve("") == []


def test_singular_column_names_work(tmp_path):
    path = tmp_path / "qa.xlsx"
    pd.DataFrame({"Question": ["What is reflexivity?"], "Answer": ["A loop."]}).to_excel(path, index=False)
    assert RAGService(RAGConfig(data_path=path)).retrieve("reflexivity")[0]["label"] == ""


def test_missing_columns_are_reported(tmp_path):
    path = tmp_path / "qa.xlsx"
    pd.DataFrame({"Prompt": ["x"]}).to_excel(path, index=False)
    with pytest.raises(ValueError, match="Missing columns"):
        RAGService(RAGConfig(data_path=path))


def test_missing_file_is_reported(tmp_path):
    with pytest.raises(FileNotFoundError):
        RAGService(RAGConfig(data_path=tmp_path / "nope.xlsx"))


def test_corpus_without_usable_rows_is_reported(tmp_path):
    path = tmp_path / "qa.xlsx"
    pd.DataFrame({"Question": ["only a question"], "Answer": [None]}).to_excel(path, index=False)
    with pytest.raises(ValueError, match="no rows with both a question and an answer"):
        RAGService(RAGConfig(data_path=path))
