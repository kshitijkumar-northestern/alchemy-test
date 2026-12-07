"""Maps tool names to handlers and runs them for the chat loop."""

from collections.abc import Callable

from . import analysis

HANDLERS: dict[str, Callable[..., dict]] = {
    "get_market_snapshot": analysis.get_market_snapshot,
    "analyze_financials": analysis.analyze_financials,
    "run_pairs_backtest": analysis.run_pairs_backtest,
    "calculate_position_size": analysis.calculate_position_size,
    "assess_reflexivity": analysis.assess_reflexivity,
}

SKILL_NAMES = frozenset(HANDLERS)


def execute_skill(name: str, args: dict | None) -> dict:
    """Run a tool call from the model. Never raises: problems are returned as {"error": ...}."""
    handler = HANDLERS.get(name)
    if not handler:
        return {"error": f"Unknown skill: {name!r}"}
    try:
        return handler(**(args or {}))
    except Exception as exc:
        return {"error": f"Skill '{name}' raised: {exc}"}
