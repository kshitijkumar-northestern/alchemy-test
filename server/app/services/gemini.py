"""Gemini client: the model menu, request deadlines, and the tool-calling chat loop."""

import functools
import logging
import time

import httpx
from google import genai
from google.genai import errors, types

from .. import config
from ..errors import NotConfiguredError
from ..skills import DECLARATIONS, execute_skill
from .prompts import NO_ANSWER_MSG, SAFETY_MSG

logger = logging.getLogger(__name__)

# Gemini models offered in the chat's model menu. Each has its own free-tier quota,
# so switching models is also the way past a "usage limit reached" error.
MODEL_MENU = [
    {"id": "models/gemini-3.8-flash", "label": "Gemini 3.8 Flash"},
    {"id": "models/gemini-3.6-flash", "label": "Gemini 3.6 Flash"},
    {"id": "models/gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash-Lite"},
]

# Rounds of tool calls Gemini may make before it has to answer. The whole loop, tool time
# included, shares one deadline of config.GEMINI_TIMEOUT_S.
MAX_TOOL_ROUNDS = 3

# Transient server errors ("high demand" 503s, 500s) are retried with exponential backoff
# while the call's deadline allows. Quota (429) and auth errors fail at once.
RETRY_STATUS_CODES = frozenset({500, 503})
RETRY_FIRST_DELAY_S = 1.0
RETRY_MAX_DELAY_S = 8.0
# A request (a retry, or another round of the tool loop) only starts with at least this much
# of its deadline left; with less it would almost certainly time out.
MIN_REQUEST_BUDGET_S = 5.0

CHAT_CONFIG = types.GenerateContentConfig(
    temperature=0.4,
    top_p=0.9,
    top_k=40,
    max_output_tokens=4096,
    tools=[
        types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name=d["name"], description=d["description"], parameters_json_schema=d["parameters"]
                )
                for d in DECLARATIONS
            ]
        )
    ],
    # The loop below runs the tools itself, so it can report which ones were used.
    automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
)

# After the last allowed round of tools the model must answer in text. The tools stay
# declared because the conversation already holds calls to them.
FINAL_ROUND_CONFIG = CHAT_CONFIG.model_copy(
    update={
        "tool_config": types.ToolConfig(
            function_calling_config=types.FunctionCallingConfig(mode=types.FunctionCallingConfigMode.NONE)
        )
    }
)

# Finish reasons that mean Gemini withheld the answer on content grounds.
BLOCKED_FINISH_REASONS = frozenset(
    {
        types.FinishReason.SAFETY,
        types.FinishReason.PROHIBITED_CONTENT,
        types.FinishReason.BLOCKLIST,
        types.FinishReason.SPII,
    }
)

# The SDK sends requests with httpx, or with its fork httpx2 when that's installed.
try:
    import httpx2

    _TRANSPORT_TIMEOUTS: tuple[type[Exception], ...] = (httpx.TimeoutException, httpx2.TimeoutException)
except ImportError:
    _TRANSPORT_TIMEOUTS = (httpx.TimeoutException,)


def resolve_model(requested: str | None) -> str:
    """Use the requested model only if it's on the menu; otherwise the configured default."""
    allowed = {m["id"] for m in MODEL_MENU} | {config.GEMINI_DEFAULT_MODEL}
    return requested if requested in allowed else config.GEMINI_DEFAULT_MODEL


def model_menu() -> dict:
    """The menu plus the default, adding the default if it isn't one of the listed models."""
    default = config.GEMINI_DEFAULT_MODEL
    models = list(MODEL_MENU)
    if default not in {m["id"] for m in models}:
        models.insert(0, {"id": default, "label": default.removeprefix("models/")})
    return {"default": default, "models": models}


@functools.lru_cache(maxsize=1)
def _client_for(api_key: str) -> genai.Client:
    return genai.Client(api_key=api_key)


def client() -> genai.Client:
    key = config.gemini_api_key()
    if not key:
        raise NotConfiguredError("Set GOOGLE_API_KEY or GEMINI_API_KEY env var.")
    return _client_for(key)


def generate(
    model: str,
    contents,
    request_config: types.GenerateContentConfig,
    timeout_s: float = config.GEMINI_TIMEOUT_S,
) -> types.GenerateContentResponse:
    """One ``generate_content`` call under a single overall deadline, retries included."""
    deadline = time.monotonic() + timeout_s
    delay = RETRY_FIRST_DELAY_S
    while True:
        remaining_ms = max(1, int((deadline - time.monotonic()) * 1000))
        attempt_config = request_config.model_copy(
            update={"http_options": types.HttpOptions(timeout=remaining_ms)}
        )
        try:
            return client().models.generate_content(model=model, contents=contents, config=attempt_config)
        except errors.APIError as exc:
            # Retry only if, after the wait, enough time is left for the retry to succeed;
            # otherwise report the real problem (model busy), not a timeout.
            if (
                exc.code not in RETRY_STATUS_CODES
                or time.monotonic() + delay + MIN_REQUEST_BUDGET_S >= deadline
            ):
                raise
            logger.info("Gemini returned %s, retrying in %.0fs", exc.code, delay)
        except _TRANSPORT_TIMEOUTS as exc:
            raise TimeoutError(f"Gemini didn't respond within {timeout_s:.0f}s") from exc
        time.sleep(delay)
        delay = min(delay * 2, RETRY_MAX_DELAY_S)


def generate_text(prompt: str, timeout_s: float = config.GEMINI_TIMEOUT_S) -> str | None:
    """A single, tool-free completion with the default model; None when the reply is empty."""
    response = generate(config.GEMINI_DEFAULT_MODEL, prompt, types.GenerateContentConfig(), timeout_s)
    return extract_text(response)


def is_blocked(response: types.GenerateContentResponse) -> bool:
    """Whether Gemini refused the prompt or withheld the reply on content grounds."""
    feedback = response.prompt_feedback
    if feedback and feedback.block_reason:
        return True
    return any(c.finish_reason in BLOCKED_FINISH_REASONS for c in response.candidates or [])


def extract_text(response: types.GenerateContentResponse) -> str | None:
    """The reply text, or None when the response was blocked or empty."""
    if is_blocked(response):
        return None
    for candidate in response.candidates or []:
        parts = (candidate.content.parts if candidate.content else None) or []
        text = "".join(p.text for p in parts if p.text and not p.thought).strip()
        if text:
            return text
    return None


def _reply(response: types.GenerateContentResponse) -> str:
    """The reply text; when there is none, a message that says whether it was blocked."""
    text = extract_text(response)
    if text:
        return text
    return SAFETY_MSG if is_blocked(response) else NO_ANSWER_MSG


def _message(role: str, text: str) -> types.Content:
    return types.Content(
        role="model" if role == "assistant" else "user", parts=[types.Part.from_text(text=text)]
    )


def chat_with_skills(
    prompt: str,
    history: list[dict] | None = None,
    model_name: str | None = None,
) -> tuple[str, list[str]]:
    """Agentic tool-calling loop under one deadline. Returns (reply_text, skills_used).

    Raises TimeoutError when too little of the deadline is left to start another round.
    """
    model = resolve_model(model_name)
    contents = [_message(m["role"], m["content"]) for m in history or []]
    contents.append(_message("user", prompt))
    skills_used: list[str] = []
    timeout_s = config.GEMINI_TIMEOUT_S
    deadline = time.monotonic() + timeout_s

    response = generate(model, contents, CHAT_CONFIG, timeout_s)
    for tool_round in range(1, MAX_TOOL_ROUNDS + 1):
        calls = response.function_calls
        if not calls:
            break
        # The model's own turn goes back verbatim: it carries the thought signatures
        # Gemini needs to continue its reasoning after the tool results.
        contents.append(response.candidates[0].content)
        results = []
        for call in calls:
            result = execute_skill(call.name, call.args)
            # Unknown tools, bad arguments, and failures come back as {"error": ...}: the
            # model still sees them, but they don't count as skills used.
            if "error" not in result:
                skills_used.append(call.name)
            results.append(types.Part.from_function_response(name=call.name, response=result))
        contents.append(types.Content(role="user", parts=results))

        remaining_s = deadline - time.monotonic()
        if remaining_s < MIN_REQUEST_BUDGET_S:
            raise TimeoutError(f"Gemini's tool loop didn't finish within {timeout_s:.0f}s")
        request_config = FINAL_ROUND_CONFIG if tool_round == MAX_TOOL_ROUNDS else CHAT_CONFIG
        response = generate(model, contents, request_config, remaining_s)

    return _reply(response), skills_used
