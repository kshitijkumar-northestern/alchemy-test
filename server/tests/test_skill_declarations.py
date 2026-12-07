"""Every tool Gemini is told about has a handler that accepts its parameters."""

import inspect

from app.skills import DECLARATIONS, SKILL_NAMES
from app.skills.registry import HANDLERS


def test_declarations_match_handlers():
    assert [d["name"] for d in DECLARATIONS] == list(HANDLERS)
    assert {d["name"] for d in DECLARATIONS} == SKILL_NAMES


def test_declared_parameters_match_handler_signatures():
    for declaration in DECLARATIONS:
        signature = inspect.signature(HANDLERS[declaration["name"]])
        schema = declaration["parameters"]
        assert set(schema["properties"]) == set(signature.parameters), declaration["name"]
        required = {n for n, p in signature.parameters.items() if p.default is inspect.Parameter.empty}
        assert set(schema["required"]) == required, declaration["name"]
