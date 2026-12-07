"""Gemini failures become short user-facing errors with stable codes."""

import httpx
import pytest
from google.genai import errors

from app.errors import NotConfiguredError, first_line, generation_error

from .gemini_fakes import busy_error, client_error, quota_error


def _detail(exc):
    err = generation_error(exc)
    return err.status_code, err.detail, err.headers


def test_quota_with_retry_info():
    status, detail, headers = _detail(quota_error("3600s"))
    assert (status, headers) == (429, {"Retry-After": "3600"})
    assert detail == {
        "code": "rate_limited",
        "message": "Alchemy has reached its Gemini usage limit. Try again in about 60 minutes.",
        "retryAfter": 3600,
    }


@pytest.mark.parametrize(
    "error, retry_after, wait",
    [
        (quota_error("41.2s"), 42, "a minute"),
        (quota_error(message="Quota exceeded. Please retry in 7200s."), 7200, "2 hours"),
        (quota_error("5340s"), 5340, "89 minutes"),
    ],
)
def test_quota_waits(error, retry_after, wait):
    _, detail, _ = _detail(error)
    assert detail["retryAfter"] == retry_after
    assert detail["message"].endswith(f"Try again in about {wait}.")


def test_quota_without_a_wait():
    status, detail, headers = _detail(quota_error())
    assert (status, headers) == (429, None)
    assert detail == {
        "code": "rate_limited",
        "message": "Alchemy has reached its Gemini usage limit. Try again later.",
    }


@pytest.mark.parametrize(
    "exc, status, code",
    [
        (busy_error(503), 503, "model_busy"),
        (busy_error(500), 503, "model_busy"),
        (busy_error(504), 504, "timeout"),
        (TimeoutError("slow"), 504, "timeout"),
        (client_error(400, "API key not valid. Please pass a valid API key."), 503, "not_configured"),
        (client_error(403, "Permission denied.", "PERMISSION_DENIED"), 503, "not_configured"),
        (client_error(404, "models/x is not found.", "NOT_FOUND"), 503, "not_configured"),
        (NotConfiguredError("Set GOOGLE_API_KEY"), 503, "not_configured"),
        (client_error(400, "Request contains an invalid argument."), 500, "generation_failed"),
        (ValueError("boom"), 500, "generation_failed"),
        (httpx.ConnectError("offline"), 500, "generation_failed"),
    ],
)
def test_error_codes(exc, status, code):
    got_status, detail, _ = _detail(exc)
    assert (got_status, detail["code"]) == (status, code)


def _retry_info(delay):
    return {"error": {"code": 429, "message": "q", "status": "RESOURCE_EXHAUSTED", "details": [delay]}}


@pytest.mark.parametrize(
    "body",
    [
        {"error": "Too many requests"},
        ["unexpected"],
        None,
        {"message": "busy"},
        _retry_info({"retryDelay": 31}),  # a number instead of "31s"
        _retry_info({"retryDelay": {"seconds": 31}}),
        _retry_info({"retryDelay": None}),
        _retry_info("not a dict"),
    ],
)
def test_quota_errors_with_unusual_bodies(body):
    status, detail, _ = _detail(errors.ClientError(429, body))
    assert (status, detail["code"]) == (429, "rate_limited")


@pytest.mark.parametrize(
    "exc, expected",
    [
        (TimeoutError(), "TimeoutError"),  # no message at all
        (ValueError("boom\nTraceback details"), "boom"),
        (ValueError("\n  \nsecond line"), "second line"),
    ],
)
def test_first_line_summarizes_any_exception(exc, expected):
    assert first_line(exc) == expected
