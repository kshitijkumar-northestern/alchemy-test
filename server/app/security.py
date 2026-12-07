"""Request security: the Arcis middleware, adapted to this API.

Three adjustments, each covered by tests/test_security_middleware.py:

1. Mass-assignment: Arcis rejects any body containing a field named ``role`` (a common
   privilege-escalation key). This API has no users or roles; ``role`` only ever appears
   as a chat message's speaker, so it is removed from the sensitive set. Every other
   default field (isAdmin, permissions, ...) stays blocked.

2. Multipart uploads: Arcis reads multipart bodies with ``request.form()`` inside a
   BaseHTTPMiddleware. That consumes the request stream without caching it, so the
   endpoint received an empty body and every upload failed with 422. For multipart
   requests the content type is hidden from Arcis and restored before routing. Arcis's
   other checks (rate limiting, bot and scanner detection, security headers) still run.

3. JSON content types: Arcis scans a body only when the raw header contains the exact
   text ``application/json``, but FastAPI parses a body as JSON for any case of it and for
   ``application/*+json`` too. ``Application/Json`` or ``application/vnd.api+json`` would
   carry an unscanned body straight to an endpoint. Every content type FastAPI would parse
   as JSON is therefore rewritten to plain ``application/json`` for the whole app; FastAPI
   parses the body exactly as before. A body with no content type is never parsed as JSON
   (FastAPI's strict content-type default), so it needs no scan.
"""

import email.message

from arcis.fastapi import ArcisMiddleware
from arcis.middleware.mass_assignment import SENSITIVE_FIELD_NAMES
from starlette.types import ASGIApp, Receive, Scope, Send

ALLOWED_FIELDS = {"role"}
MASS_ASSIGN_FIELDS = sorted(SENSITIVE_FIELD_NAMES - ALLOWED_FIELDS)

_CONTENT_TYPE = b"content-type"
_MULTIPART = b"multipart/form-data"
_JSON = b"application/json"
_STASH_KEY = "alchemy.hidden_content_type"


def _parsed_as_json(content_type: bytes) -> bool:
    """Whether FastAPI reads a body with this content type as JSON.

    Mirrors the check in fastapi/routing.py so the two can't disagree.
    """
    message = email.message.Message()
    message["content-type"] = content_type.decode("latin-1")
    if message.get_content_maintype() != "application":
        return False
    subtype = message.get_content_subtype()
    return subtype == "json" or subtype.endswith("+json")


class _RestoreContentType:
    """Puts the multipart content type back once the request is past Arcis."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        hidden = scope.get(_STASH_KEY)
        if hidden is not None:
            scope = {**scope, "headers": [*scope["headers"], (_CONTENT_TYPE, hidden)]}
        await self.app(scope, receive, send)


class SecurityMiddleware:
    """ArcisMiddleware with the adjustments described in the module docstring."""

    def __init__(self, app: ASGIApp) -> None:
        self.arcis = ArcisMiddleware(_RestoreContentType(app), mass_assign_fields=MASS_ASSIGN_FIELDS)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            # Starlette (and so Arcis and FastAPI) reads the first content-type header.
            content_type = next((v for k, v in scope["headers"] if k == _CONTENT_TYPE), None)
            if content_type is not None:
                others = [(k, v) for k, v in scope["headers"] if k != _CONTENT_TYPE]
                if content_type.lower().startswith(_MULTIPART):
                    scope = {**scope, "headers": others, _STASH_KEY: content_type}
                elif _parsed_as_json(content_type):
                    scope = {**scope, "headers": [*others, (_CONTENT_TYPE, _JSON)]}
        await self.arcis(scope, receive, send)
