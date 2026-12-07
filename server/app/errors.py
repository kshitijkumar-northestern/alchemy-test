"""User-facing API errors: short messages plus stable codes the frontend can branch on."""

import math
import re

from fastapi import HTTPException
from google.genai import errors as genai_errors

BUSY = "Gemini is overloaded right now. Try again in a minute."


class NotConfiguredError(RuntimeError):
    """No Gemini API key is set."""


def api_error(status: int, code: str, message: str, retry_after: int | None = None) -> HTTPException:
    """A user-facing error: a short message plus a stable code the frontend can branch on."""
    detail = {"code": code, "message": message}
    headers = None
    if retry_after:
        detail["retryAfter"] = retry_after
        headers = {"Retry-After": str(retry_after)}
    return HTTPException(status, detail=detail, headers=headers)


def _humanize_wait(seconds: int) -> str:
    if seconds < 90:
        return "a minute"
    minutes = round(seconds / 60)
    return f"{minutes} minutes" if minutes < 90 else f"{round(minutes / 60)} hours"


def _retry_after(exc: genai_errors.APIError) -> int | None:
    """Seconds Gemini asks us to wait before retrying, from its RetryInfo detail (``"3600s"``)."""
    body = exc.details.get("error") if isinstance(exc.details, dict) else None
    for detail in (body.get("details") if isinstance(body, dict) else None) or []:
        delay = detail.get("retryDelay") if isinstance(detail, dict) else None
        match = re.fullmatch(r"(\d+(?:\.\d+)?)s", delay) if isinstance(delay, str) else None
        if match:
            return math.ceil(float(match.group(1)))
    match = re.search(r"retry in (\d+(?:\.\d+)?)s", exc.message or "")
    return math.ceil(float(match.group(1))) if match else None


def first_line(exc: BaseException) -> str:
    """A one-line summary of an exception for the log: its first non-blank line, else its type.

    Some exceptions (a bare ``TimeoutError()``) have no message at all.
    """
    return next((line for line in str(exc).splitlines() if line.strip()), type(exc).__name__)


def not_configured() -> HTTPException:
    return api_error(503, "not_configured", "Alchemy's connection to Gemini isn't set up correctly.")


def _api_error_from_gemini(exc: genai_errors.APIError) -> HTTPException | None:
    if exc.code == 429:
        wait = _retry_after(exc)
        when = f"Try again in about {_humanize_wait(wait)}." if wait else "Try again later."
        return api_error(429, "rate_limited", f"Alchemy has reached its Gemini usage limit. {when}", wait)
    if exc.code in (500, 502, 503):
        return api_error(503, "model_busy", BUSY)
    if exc.code == 504:
        return api_error(504, "timeout", "Gemini took too long to respond. Try again.")
    if exc.code in (401, 403, 404) or (exc.code == 400 and "api key" in (exc.message or "").lower()):
        return not_configured()
    return None


def generation_error(exc: Exception) -> HTTPException:
    """Translate a Gemini failure into a short, user-facing error. Raw details stay in the log."""
    if isinstance(exc, genai_errors.APIError):
        mapped = _api_error_from_gemini(exc)
        if mapped:
            return mapped
    if isinstance(exc, TimeoutError):
        return api_error(504, "timeout", "Gemini took too long to respond. Try again.")
    if isinstance(exc, NotConfiguredError):
        return not_configured()
    return api_error(500, "generation_failed", "Alchemy couldn't generate a reply. Try again.")
