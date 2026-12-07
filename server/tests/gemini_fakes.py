"""Stand-ins for the Gemini API: real google-genai response types, fake transport."""

from google.genai import errors, types


def quota_error(retry_delay: str | None = None, message: str = "Quota exceeded.") -> errors.ClientError:
    details = (
        [{"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": retry_delay}]
        if retry_delay
        else []
    )
    body = {"error": {"code": 429, "message": message, "status": "RESOURCE_EXHAUSTED", "details": details}}
    return errors.ClientError(429, body)


def busy_error(code: int = 503) -> errors.ServerError:
    return errors.ServerError(
        code, {"error": {"code": code, "message": "The model is overloaded.", "status": "UNAVAILABLE"}}
    )


def client_error(code: int, message: str, status: str = "INVALID_ARGUMENT") -> errors.ClientError:
    return errors.ClientError(code, {"error": {"code": code, "message": message, "status": status}})


def text_response(text: str, finish_reason: str = "STOP") -> types.GenerateContentResponse:
    return types.GenerateContentResponse(
        candidates=[
            types.Candidate(
                content=types.Content(role="model", parts=[types.Part(text=text)]),
                finish_reason=finish_reason,
            )
        ]
    )


def tool_call_response(*calls: tuple[str, dict]) -> types.GenerateContentResponse:
    parts = [types.Part(function_call=types.FunctionCall(name=name, args=args)) for name, args in calls]
    return types.GenerateContentResponse(
        candidates=[types.Candidate(content=types.Content(role="model", parts=parts))]
    )


class FakeModels:
    """``client.models``: replays scripted responses (or raises scripted errors) and records requests."""

    def __init__(self, script):
        self.script = list(script)
        self.requests = []

    def generate_content(self, *, model, contents, config):
        self.requests.append(
            {
                "model": model,
                "contents": list(contents) if isinstance(contents, list) else contents,
                "config": config,
            }
        )
        step = self.script.pop(0)
        if isinstance(step, Exception):
            raise step
        return step


class FakeClient:
    def __init__(self, *script):
        self.models = FakeModels(script)
