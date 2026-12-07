"""Prompt text for chat replies: mode boosts, tool instructions, and fallbacks."""

from ..schemas import ChatRequest

SAFETY_MSG = (
    "I appreciate your question, but I'm unable to provide a response "
    "on this particular topic. Please try rephrasing your question to "
    "focus on Soros's general investment philosophy, reflexivity theory, "
    "or macro-economic concepts."
)

# Gemini answered with no text (no reply at all, or it ran out of tool rounds). Unlike
# SAFETY_MSG, nothing was blocked, so the user is simply invited to ask again.
NO_ANSWER_MSG = "I couldn't put an answer together this time. Try asking again or rephrasing."

MODE_BOOST = {
    "charts": (
        "\n\n[MODE: CHARTS]\n"
        "Focus on trends, price action, technical signals, moving averages, "
        "support/resistance levels. Describe what a chart would reveal and "
        "what Soros would read from it. Reference specific numbers."
    ),
    "research": (
        "\n\n[MODE: DEEP RESEARCH]\n"
        "Go in-depth. Cover historical parallels, multiple angles, contrarian "
        "viewpoints, interconnected macro factors. Write 3-4 detailed paragraphs. "
        "Cite specific events, dates, and Soros quotes where relevant."
    ),
    "analytics": (
        "\n\n[MODE: ANALYTICS]\n"
        "Focus on quantitative analysis: ratios, percentages, statistical patterns. "
        "If file data is present, extract key metrics and trends. Present numbers "
        "clearly and flag anomalies Soros would notice."
    ),
}


def build_prompt(req: ChatRequest, result: dict, tools: bool = True) -> str:
    """The RAG prompt plus file context, mode boost, and (for Gemini) tool instructions."""
    prompt = result["prompt"]
    if req.file_context:
        prompt += f"\n\n[CONTEXT - UPLOADED FILE DATA]\n{req.file_context}"
    if req.mode in MODE_BOOST:
        prompt += MODE_BOOST[req.mode]
    ticker = result.get("ticker")
    if ticker and not tools:
        prompt += (
            f"\n\n[NOTE]\nThe user mentioned ticker {ticker}, but live market data is "
            f"unavailable right now. Do not invent prices or ratios; say live data is "
            f"unavailable and answer conceptually."
        )
    elif ticker:
        prompt += (
            f"\n\n[SKILL INSTRUCTIONS]\n"
            f"The user mentioned ticker {ticker}. You have tools available. "
            f"You MUST call at least one relevant tool before responding:\n"
            f"- assess_reflexivity('{ticker}') — to score Soros reflexivity\n"
            f"- get_market_snapshot('{ticker}') — for live price/MA/volatility\n"
            f"- analyze_financials('{ticker}') — for fundamental ratios\n"
            f"Call the most relevant tool(s) first, then synthesize the results "
            f"into your educational response."
        )
    return prompt


def no_match_prompt(message: str) -> str:
    """Corpus miss: Gemini can still answer through its tools."""
    return (
        f"You are a Soros-inspired financial advisor assistant.\n"
        f"The user asked: {message}\n\n"
        f"No relevant Soros Q&A was found for this topic. "
        f"Use your available tools if the question concerns market data, "
        f"financial analysis, position sizing, or reflexivity. "
        f"Otherwise explain what topics you can help with."
    )


def fallback_prompt(req: ChatRequest, result: dict) -> str:
    """Prompt for the local model, which has no tools and no live data."""
    if not result.get("error"):
        return build_prompt(req, result, tools=False)
    return (
        "You are an educational assistant on George Soros's investment philosophy "
        "(reflexivity, boom-bust cycles, fallibility, risk). You never give financial advice.\n"
        f"The user asked: {req.message}\n\n"
        "No matching entry was found in the Soros Q&A corpus, and live market data is "
        "unavailable right now. Answer from Soros's published ideas where relevant; if the "
        "question needs current prices or financials, say that live data is unavailable. "
        "Otherwise, briefly explain what topics you can help with."
    )
