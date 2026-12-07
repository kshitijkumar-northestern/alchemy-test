"""Chat endpoint: Gemini answers, the local fallback, and every error path."""

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import create_app
from app.services import gemini, knowledge_base, local_llm

from .conftest import BROWSER_HEADERS
from .gemini_fakes import busy_error, quota_error

QUOTA = quota_error(retry_delay="3600s")


@pytest.fixture
def gemini_calls(monkeypatch):
    calls = []

    def fake(prompt, history, model=None):
        calls.append({"prompt": prompt, "history": history, "model": model})
        return "Gemini answer.", ["assess_reflexivity"]

    monkeypatch.setattr(gemini, "chat_with_skills", fake)
    return calls


def _fail_gemini(monkeypatch, exc):
    def fail(prompt, history, model=None):
        raise exc

    monkeypatch.setattr(gemini, "chat_with_skills", fail)


def test_gemini_answer_with_tools_and_sources(client, gemini_calls):
    r = client.post(
        "/api/rag", json={"message": "What is reflexivity?", "model": "models/gemini-3.5-flash-lite"}
    )

    assert r.status_code == 200
    assert r.json() == {
        "reply": "Gemini answer.",
        "skills_used": ["assess_reflexivity"],
        "sources": [
            {"question": "Q1", "score": 0.712},
            {"question": "Q2", "score": 0.6},
            {"question": "Q3", "score": 0.55},
        ],
        "answered_by": None,
        "fallback_reason": None,
    }
    (call,) = gemini_calls
    assert call["prompt"] == "PROMPT" and call["model"] == "models/gemini-3.5-flash-lite"


def test_only_the_last_ten_messages_are_sent(client, gemini_calls):
    history = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"m{i}"} for i in range(14)]
    client.post("/api/rag", json={"message": "next", "history": history})
    assert [m["content"] for m in gemini_calls[0]["history"]] == [f"m{i}" for i in range(4, 14)]


def test_mode_and_file_context_extend_the_prompt(client, gemini_calls):
    client.post("/api/rag", json={"message": "x", "mode": "research", "file_context": "File: a.csv"})
    prompt = gemini_calls[0]["prompt"]
    assert prompt.startswith("PROMPT\n\n[CONTEXT - UPLOADED FILE DATA]\nFile: a.csv")
    assert "[MODE: DEEP RESEARCH]" in prompt


def test_ticker_questions_instruct_gemini_to_use_tools(client, fake_kb, gemini_calls):
    fake_kb.result = {**fake_kb.result, "ticker": "NVDA"}
    client.post("/api/rag", json={"message": "Is NVDA overvalued?"})
    assert "You MUST call at least one relevant tool" in gemini_calls[0]["prompt"]
    assert "assess_reflexivity('NVDA')" in gemini_calls[0]["prompt"]


def test_corpus_miss_still_lets_gemini_answer_with_tools(client, fake_kb, gemini_calls):
    fake_kb.result = {"question": "x", "prompt": "", "retrieved": [], "error": "Not covered."}
    r = client.post("/api/rag", json={"message": "Price of gold today?"})
    assert r.json()["sources"] is None
    assert "No relevant Soros Q&A was found" in gemini_calls[0]["prompt"]
    assert "The user asked: Price of gold today?" in gemini_calls[0]["prompt"]


def test_unknown_mode_is_rejected(client, gemini_calls):
    r = client.post("/api/rag", json={"message": "x", "mode": "nonsense"})
    assert r.status_code == 400
    assert r.json()["detail"] == {
        "code": "invalid_mode",
        "message": "Unknown mode 'nonsense'. Use one of: analytics, charts, research.",
    }
    assert gemini_calls == []


def test_missing_knowledge_base_is_reported(client, monkeypatch, gemini_calls):
    monkeypatch.setattr(knowledge_base, "_service", None)
    monkeypatch.setattr(knowledge_base, "_error", "file missing")
    r = client.post("/api/rag", json={"message": "x"})
    assert (r.status_code, r.json()["detail"]["code"]) == (503, "rag_unavailable")


def test_local_model_answers_when_gemini_is_out_of_quota(client, fake_kb, monkeypatch):
    _fail_gemini(monkeypatch, QUOTA)
    fake_kb.result = {**fake_kb.result, "ticker": "NVDA"}
    seen = {}

    def local(prompt, history):
        seen.update(prompt=prompt, history=history)
        return "Local answer."

    monkeypatch.setattr(local_llm, "generate", local)
    r = client.post(
        "/api/rag", json={"message": "Is NVDA overvalued?", "history": [{"role": "user", "content": "hi"}]}
    )

    body = r.json()
    assert r.status_code == 200
    assert (body["reply"], body["answered_by"], body["fallback_reason"]) == (
        "Local answer.",
        config.FALLBACK_LABEL,
        "rate_limited",
    )
    assert body["skills_used"] is None and len(body["sources"]) == 3
    assert "live market data is unavailable" in seen["prompt"] and "You MUST call" not in seen["prompt"]
    assert seen["history"] == [{"role": "user", "content": "hi"}]


def test_local_model_answers_corpus_misses_without_tools(client, fake_kb, monkeypatch):
    _fail_gemini(monkeypatch, QUOTA)
    fake_kb.result = {"question": "x", "prompt": "", "retrieved": [], "error": "Not covered."}
    seen = {}
    monkeypatch.setattr(
        local_llm, "generate", lambda prompt, history: seen.setdefault("prompt", prompt) and "ok"
    )
    client.post("/api/rag", json={"message": "Price of gold?"})
    assert "No matching entry was found in the Soros Q&A corpus" in seen["prompt"]


def test_gemini_error_is_returned_when_the_local_model_also_fails(client, monkeypatch):
    _fail_gemini(monkeypatch, QUOTA)

    def offline(prompt, history):
        raise ConnectionRefusedError("ollama not running")

    monkeypatch.setattr(local_llm, "generate", offline)
    r = client.post("/api/rag", json={"message": "x"})
    assert r.status_code == 429
    assert r.headers["Retry-After"] == "3600"
    assert r.json()["detail"] == {
        "code": "rate_limited",
        "message": "Alchemy has reached its Gemini usage limit. Try again in about 60 minutes.",
        "retryAfter": 3600,
    }


def test_fallback_can_be_disabled(client, monkeypatch):
    _fail_gemini(monkeypatch, busy_error())
    monkeypatch.setattr(config, "FALLBACK_MODEL", "")
    called = []
    monkeypatch.setattr(local_llm, "generate", lambda *a: called.append(a) or "x")
    r = client.post("/api/rag", json={"message": "x"})
    assert (r.status_code, r.json()["detail"]["code"]) == (503, "model_busy")
    assert called == []


@pytest.mark.parametrize("exc", [TimeoutError(), busy_error(503)])
def test_errors_with_or_without_a_message_still_fall_back(client, monkeypatch, exc):
    _fail_gemini(monkeypatch, exc)
    monkeypatch.setattr(config, "FALLBACK_MODEL", "gemma3:4b")
    monkeypatch.setattr(local_llm, "generate", lambda prompt, history: "Local answer.")
    r = client.post("/api/rag", json={"message": "x"})
    assert r.status_code == 200
    expected_reason = "timeout" if isinstance(exc, TimeoutError) else "model_busy"
    assert (r.json()["answered_by"], r.json()["fallback_reason"]) == (config.FALLBACK_LABEL, expected_reason)


def test_errors_without_a_message_are_reported_when_there_is_no_fallback(client, monkeypatch):
    _fail_gemini(monkeypatch, TimeoutError())
    monkeypatch.setattr(config, "FALLBACK_MODEL", "")
    r = client.post("/api/rag", json={"message": "x"})
    assert (r.status_code, r.json()["detail"]["code"]) == (504, "timeout")


def test_cross_origin_pages_can_read_the_retry_wait(data_dirs, fake_kb, monkeypatch):
    origin = "http://localhost:5173"
    monkeypatch.setattr(config, "CORS_ORIGINS", [origin])
    _fail_gemini(monkeypatch, QUOTA)
    monkeypatch.setattr(config, "FALLBACK_MODEL", "")
    client = TestClient(create_app(), headers={**BROWSER_HEADERS, "Origin": origin})

    r = client.post("/api/rag", json={"message": "x"})
    assert (r.status_code, r.headers["Retry-After"]) == (429, "3600")
    assert r.headers["Access-Control-Allow-Origin"] == origin
    exposed = [h.strip().lower() for h in r.headers["Access-Control-Expose-Headers"].split(",")]
    assert "retry-after" in exposed


def test_model_menu(client):
    body = client.get("/api/models").json()
    assert body["default"] == config.GEMINI_DEFAULT_MODEL
    assert [m["id"] for m in body["models"]][-3:] == [m["id"] for m in gemini.MODEL_MENU]


def test_model_menu_lists_an_unlisted_default_first(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_DEFAULT_MODEL", "models/custom-model")
    body = client.get("/api/models").json()
    assert body["default"] == "models/custom-model"
    assert body["models"][0] == {"id": "models/custom-model", "label": "custom-model"}
    assert len(body["models"]) == len(gemini.MODEL_MENU) + 1


def test_health_reports_the_knowledge_base(client, monkeypatch):
    assert client.get("/health").json() == {"status": "ok", "rag_error": None}
    monkeypatch.setattr(knowledge_base, "_service", None)
    monkeypatch.setattr(knowledge_base, "_error", "file missing")
    assert client.get("/health").json() == {"status": "error", "rag_error": "file missing"}
