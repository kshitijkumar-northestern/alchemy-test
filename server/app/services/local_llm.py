"""Local fallback model served by Ollama.

When Gemini can't answer (quota used up, overloaded, unreachable, misconfigured), a local
model answers from the same retrieved context. It has no tool calling, so live market
tools are off for those replies.
"""

import json
import urllib.request

from .. import config


def generate(prompt: str, history: list[dict]) -> str:
    """One non-streaming chat turn against Ollama's /api/chat."""
    messages = [{"role": m["role"], "content": m["content"]} for m in history]
    messages.append({"role": "user", "content": prompt})
    body = json.dumps(
        {
            "model": config.FALLBACK_MODEL,
            "messages": messages,
            "stream": False,
            "options": {"temperature": 0.4, "num_ctx": 8192, "num_predict": 1024},
        }
    ).encode()
    request = urllib.request.Request(
        f"{config.OLLAMA_URL}/api/chat", data=body, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=config.FALLBACK_TIMEOUT_S) as resp:
        data = json.load(resp)
    text = ((data.get("message") or {}).get("content") or "").strip()
    if not text:
        raise RuntimeError("Local model returned an empty reply.")
    return text
