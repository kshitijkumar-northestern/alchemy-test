"""The Gemini tool-calling loop and request deadlines, against a fake client."""

import httpx
import pytest
from google.genai import errors, types

from app import config
from app.errors import NotConfiguredError
from app.services import gemini
from app.services.prompts import NO_ANSWER_MSG, SAFETY_MSG
from app.skills import registry

from .gemini_fakes import FakeClient, busy_error, quota_error, text_response, tool_call_response


@pytest.fixture
def use_client(monkeypatch):
    def install(*script):
        fake = FakeClient(*script)
        monkeypatch.setattr(gemini, "client", lambda: fake)
        return fake.models

    monkeypatch.setattr(gemini, "RETRY_FIRST_DELAY_S", 0.0)
    return install


@pytest.fixture
def skills(monkeypatch):
    calls = []

    def fake_execute(name, args):
        calls.append((name, args))
        return {"ticker": args.get("ticker"), "price": 1.0}

    monkeypatch.setattr(gemini, "execute_skill", fake_execute)
    return calls


class FakeClock:
    """Stands in for the ``time`` module inside gemini.py: sleeping just moves the clock on."""

    def __init__(self):
        self.now = 1000.0
        self.sleeps = []

    def monotonic(self):
        return self.now

    def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.now += seconds


@pytest.fixture
def clock(monkeypatch):
    fake = FakeClock()
    monkeypatch.setattr(gemini, "time", fake)
    return fake


def take_seconds(clock, models, *durations):
    """Request i to ``models`` takes durations[i] seconds (0 once they run out). A request
    whose own timeout is shorter times out the way the SDK's transport does."""
    replay, queue = models.generate_content, list(durations)

    def generate_content(*, model, contents, config):
        duration = queue.pop(0) if queue else 0.0
        budget_s = config.http_options.timeout / 1000
        if duration > budget_s:
            clock.now += budget_s
            models.requests.append({"model": model, "contents": contents, "config": config})
            raise httpx.ReadTimeout("deadline passed")
        clock.now += duration
        return replay(model=model, contents=contents, config=config)

    models.generate_content = generate_content


def _text(content):
    return [p.text for p in content.parts]


def _calling_mode(request):
    tool_config = request["config"].tool_config
    return tool_config.function_calling_config.mode if tool_config else None


def test_plain_answer_sends_history_and_prompt(use_client):
    models = use_client(text_response("  Reflexivity is a loop.  "))
    history = [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}]

    assert gemini.chat_with_skills("PROMPT", history, "models/gemini-3.5-flash-lite") == (
        "Reflexivity is a loop.",
        [],
    )

    (request,) = models.requests
    assert request["model"] == "models/gemini-3.5-flash-lite"
    assert [(c.role, _text(c)) for c in request["contents"]] == [
        ("user", ["hi"]),
        ("model", ["hello"]),
        ("user", ["PROMPT"]),
    ]
    cfg = request["config"]
    assert (cfg.temperature, cfg.top_p, cfg.top_k, cfg.max_output_tokens) == (0.4, 0.9, 40, 4096)
    assert cfg.automatic_function_calling.disable is True
    declared = [f.name for f in cfg.tools[0].function_declarations]
    assert declared == [
        "get_market_snapshot",
        "analyze_financials",
        "run_pairs_backtest",
        "calculate_position_size",
        "assess_reflexivity",
    ]
    assert 0 < cfg.http_options.timeout <= config.GEMINI_TIMEOUT_S * 1000


def test_unknown_models_fall_back_to_the_default(use_client):
    models = use_client(text_response("ok"))
    gemini.chat_with_skills("x", None, "models/not-on-the-menu")
    assert models.requests[0]["model"] == config.GEMINI_DEFAULT_MODEL


def test_tool_calls_run_and_their_results_go_back(use_client, skills):
    models = use_client(
        tool_call_response(
            ("get_market_snapshot", {"ticker": "NVDA"}), ("assess_reflexivity", {"ticker": "NVDA"})
        ),
        text_response("NVDA answer."),
    )

    assert gemini.chat_with_skills("Is NVDA in a bubble?") == (
        "NVDA answer.",
        ["get_market_snapshot", "assess_reflexivity"],
    )
    assert skills == [("get_market_snapshot", {"ticker": "NVDA"}), ("assess_reflexivity", {"ticker": "NVDA"})]

    second = models.requests[1]["contents"]
    assert [c.role for c in second] == ["user", "model", "user"]
    assert second[1].parts[0].function_call.name == "get_market_snapshot"  # the model's turn, verbatim
    responses = [p.function_response for p in second[2].parts]
    assert [(r.name, r.response) for r in responses] == [
        ("get_market_snapshot", {"ticker": "NVDA", "price": 1.0}),
        ("assess_reflexivity", {"ticker": "NVDA", "price": 1.0}),
    ]


def test_the_last_tool_round_must_answer_in_text(use_client, skills):
    call = ("get_market_snapshot", {"ticker": "X"})
    models = use_client(
        *[tool_call_response(call) for _ in range(gemini.MAX_TOOL_ROUNDS)], text_response("Final answer.")
    )
    assert gemini.chat_with_skills("x") == ("Final answer.", ["get_market_snapshot"] * gemini.MAX_TOOL_ROUNDS)
    # Function calling is switched off only for the request after the last allowed round.
    assert [_calling_mode(r) for r in models.requests] == [None] * gemini.MAX_TOOL_ROUNDS + [
        types.FunctionCallingConfigMode.NONE
    ]
    assert models.requests[-1]["config"].tools == gemini.CHAT_CONFIG.tools


def test_tool_rounds_are_capped(use_client, skills):
    # Even if the model keeps asking for tools, the loop stops and says so neutrally:
    # the topic isn't off-limits, the answer just didn't come together.
    call = ("get_market_snapshot", {"ticker": "X"})
    models = use_client(*[tool_call_response(call) for _ in range(gemini.MAX_TOOL_ROUNDS + 1)])
    text, used = gemini.chat_with_skills("x")
    assert text == NO_ANSWER_MSG
    assert len(models.requests) == gemini.MAX_TOOL_ROUNDS + 1
    assert used == ["get_market_snapshot"] * gemini.MAX_TOOL_ROUNDS


@pytest.mark.parametrize("finish_reason", ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"])
def test_blocked_replies_get_the_safety_message(use_client, finish_reason):
    use_client(text_response("unsafe", finish_reason=finish_reason))
    assert gemini.chat_with_skills("x") == (SAFETY_MSG, [])


@pytest.mark.parametrize(
    "response",
    [
        text_response("   "),
        text_response("", finish_reason="MAX_TOKENS"),
        types.GenerateContentResponse(candidates=[]),
    ],
)
def test_empty_replies_get_a_neutral_message(use_client, response):
    use_client(response)
    assert gemini.chat_with_skills("x") == (NO_ANSWER_MSG, [])


def test_only_skills_that_ran_are_reported(use_client, monkeypatch):
    def broken(symbol):
        raise RuntimeError("upstream down")

    monkeypatch.setitem(registry.HANDLERS, "get_market_snapshot", lambda ticker: {"ticker": ticker})
    monkeypatch.setitem(registry.HANDLERS, "analyze_financials", broken)
    models = use_client(
        tool_call_response(
            ("launch_rockets", {}),  # a tool the model made up
            ("get_market_snapshot", {"ticker": "NVDA"}),
            ("analyze_financials", {"symbol": "NVDA"}),  # raises
            ("assess_reflexivity", {"bogus": 1}),  # bad arguments
        ),
        text_response("ok"),
    )

    assert gemini.chat_with_skills("x") == ("ok", ["get_market_snapshot"])
    # Every result, errors included, still goes back so the model can explain what failed.
    sent = [p.function_response for p in models.requests[1]["contents"][-1].parts]
    assert [r.name for r in sent] == [
        "launch_rockets",
        "get_market_snapshot",
        "analyze_financials",
        "assess_reflexivity",
    ]
    assert [sorted(r.response) for r in sent] == [["error"], ["ticker"], ["error"], ["error"]]


def test_tool_rounds_share_one_deadline(use_client, clock, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_TIMEOUT_S", 60.0)
    models = use_client(tool_call_response(("get_market_snapshot", {"ticker": "NVDA"})), text_response("ok"))
    take_seconds(clock, models, 20)

    def slow_skill(name, args):
        clock.now += 10  # tool time counts against the deadline too
        return {"price": 1.0}

    monkeypatch.setattr(gemini, "execute_skill", slow_skill)
    assert gemini.chat_with_skills("x") == ("ok", ["get_market_snapshot"])
    assert [r["config"].http_options.timeout for r in models.requests] == [60_000, 30_000]


def test_no_round_starts_without_a_useful_budget(use_client, clock, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_TIMEOUT_S", 60.0)
    models = use_client(
        tool_call_response(("get_market_snapshot", {"ticker": "NVDA"})), text_response("late")
    )
    take_seconds(clock, models, 50)
    left_s = gemini.MIN_REQUEST_BUDGET_S / 2

    def slow_skill(name, args):
        clock.now += 10 - left_s
        return {"price": 1.0}

    monkeypatch.setattr(gemini, "execute_skill", slow_skill)
    with pytest.raises(TimeoutError):
        gemini.chat_with_skills("x")
    assert len(models.requests) == 1


def test_blocked_prompts_get_the_safety_message(use_client):
    use_client(
        types.GenerateContentResponse(
            prompt_feedback=types.GenerateContentResponsePromptFeedback(block_reason="SAFETY")
        )
    )
    assert gemini.chat_with_skills("x") == (SAFETY_MSG, [])


def test_thoughts_are_not_part_of_the_reply():
    response = types.GenerateContentResponse(
        candidates=[
            types.Candidate(
                content=types.Content(
                    role="model",
                    parts=[types.Part(text="thinking...", thought=True), types.Part(text="Answer.")],
                )
            )
        ]
    )
    assert gemini.extract_text(response) == "Answer."


def test_busy_errors_are_retried(use_client):
    models = use_client(busy_error(503), busy_error(500), text_response("ok"))
    assert gemini.chat_with_skills("x") == ("ok", [])
    assert len(models.requests) == 3


def test_quota_errors_are_not_retried(use_client):
    models = use_client(quota_error("60s"), text_response("never sent"))
    with pytest.raises(errors.ClientError):
        gemini.chat_with_skills("x")
    assert len(models.requests) == 1


def test_retries_stop_at_the_deadline(use_client, monkeypatch):
    monkeypatch.setattr(gemini, "RETRY_FIRST_DELAY_S", 0.02)
    monkeypatch.setattr(gemini, "MIN_REQUEST_BUDGET_S", 0.0)
    models = use_client(*[busy_error() for _ in range(50)])
    with pytest.raises(errors.ServerError):
        gemini.generate("m", "x", gemini.CHAT_CONFIG, timeout_s=0.1)
    assert 2 <= len(models.requests) < 10


def test_retries_need_a_useful_budget_left(use_client, clock, monkeypatch):
    # A retry that would start with only moments to spare would just time out, turning a
    # "model busy" into a misleading "timeout". The 503 is reported instead.
    monkeypatch.setattr(gemini, "RETRY_FIRST_DELAY_S", 1.0)
    models = use_client(*[busy_error() for _ in range(5)])
    take_seconds(clock, models, 3, 3, 3)
    with pytest.raises(errors.ServerError):
        gemini.generate("m", "x", gemini.CHAT_CONFIG, timeout_s=10)
    assert len(models.requests) == 2
    assert clock.sleeps == [1.0]


def test_transport_timeouts_become_timeout_errors(use_client):
    use_client(httpx.ReadTimeout("slow"))
    with pytest.raises(TimeoutError):
        gemini.generate("m", "x", gemini.CHAT_CONFIG, timeout_s=5)


def test_generate_text_uses_the_default_model_and_deadline(use_client):
    models = use_client(text_response(" note "), text_response(""))
    assert gemini.generate_text("p", timeout_s=20) == "note"
    assert gemini.generate_text("p", timeout_s=20) is None
    request = models.requests[0]
    assert request["model"] == config.GEMINI_DEFAULT_MODEL and request["contents"] == "p"
    assert request["config"].tools is None
    assert 19_000 < request["config"].http_options.timeout <= 20_000


def test_missing_key_is_a_configuration_error(monkeypatch):
    monkeypatch.setattr(config, "gemini_api_key", lambda: None)
    with pytest.raises(NotConfiguredError):
        gemini.client()
