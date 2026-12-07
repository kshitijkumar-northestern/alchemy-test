"""Chat replies: retrieve context, answer with Gemini, fall back to the local model."""

import asyncio
import logging

from .. import config
from ..errors import api_error, first_line, generation_error
from ..schemas import ChatRequest, ChatResponse
from . import gemini, knowledge_base, local_llm, prompts

logger = logging.getLogger(__name__)

HISTORY_TURNS = 10  # last 10 messages (5 turns) keep the prompt within budget
MAX_SOURCES = 3


async def answer(req: ChatRequest) -> ChatResponse:
    # Retrieval embeds the question and may fetch market data: keep it off the event loop.
    rag = await asyncio.to_thread(knowledge_base.get_service)
    if not rag:
        raise api_error(
            503, "rag_unavailable", "Alchemy's knowledge base didn't load. Restart the backend and try again."
        )
    if req.mode and req.mode not in prompts.MODE_BOOST:
        raise api_error(
            400,
            "invalid_mode",
            f"Unknown mode '{req.mode}'. Use one of: {', '.join(sorted(prompts.MODE_BOOST))}.",
        )

    result = await asyncio.to_thread(rag.build_rag_request, req.message)
    prompt = (
        prompts.no_match_prompt(req.message) if result.get("error") else prompts.build_prompt(req, result)
    )
    history = [m.model_dump() for m in (req.history or [])[-HISTORY_TURNS:]]
    sources = [
        {"question": item["question"], "score": round(item["score"], 3)}
        for item in (result.get("retrieved") or [])[:MAX_SOURCES]
    ] or None

    try:
        text, skills = await asyncio.to_thread(gemini.chat_with_skills, prompt, history, req.model)
        return ChatResponse(reply=text, skills_used=skills or None, sources=sources)
    except Exception as exc:
        gemini_exc = exc  # `exc` is unbound once this block ends
        err = generation_error(exc)
        if err.detail["code"] == "generation_failed":
            logger.exception("Generation failed")
        else:
            logger.warning("Generation failed (%s): %s", err.detail["code"], first_line(exc))
        if not config.FALLBACK_MODEL:
            raise err from exc

    try:
        text = await asyncio.to_thread(local_llm.generate, prompts.fallback_prompt(req, result), history)
    except Exception as fallback_exc:
        # Ollama not running, model not pulled, or too slow: surface the original Gemini error.
        logger.warning("Local fallback (%s) failed: %s", config.FALLBACK_MODEL, fallback_exc)
        raise err from gemini_exc
    logger.info("Answered with local fallback %s (%s)", config.FALLBACK_MODEL, err.detail["code"])
    return ChatResponse(
        reply=text, sources=sources, answered_by=config.FALLBACK_LABEL, fallback_reason=err.detail["code"]
    )
