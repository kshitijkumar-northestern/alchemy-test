"""Runtime settings, read once from the environment and server/.env."""

import os
from pathlib import Path

from dotenv import load_dotenv

SERVER_DIR = Path(__file__).resolve().parent.parent
load_dotenv(SERVER_DIR / ".env")

# --- Paths ---
DATA_DIR = SERVER_DIR / "data"
HISTORY_DIR = DATA_DIR / "history"
UPLOADS_DIR = DATA_DIR / "uploads"
CORPUS_PATH = Path(os.getenv("SOROS_QA_PATH") or DATA_DIR / "corpus" / "soros_qa.xlsx")

# --- Server ---
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()] or ["*"]

# --- Gemini ---
GEMINI_DEFAULT_MODEL = os.getenv("GEMINI_MODEL_NAME", "models/gemini-3.8-flash")
# Deadline for a Gemini reply, retries of transient 503/500 errors included. A chat reply's
# whole tool loop (every round and every tool run) shares one such deadline.
GEMINI_TIMEOUT_S = float(os.getenv("GEMINI_TIMEOUT_S", "60"))


def gemini_api_key() -> str | None:
    return os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY")


# --- Local fallback (Ollama) ---
# When Gemini can't answer, a local model served by Ollama answers instead.
# FALLBACK_MODEL="" disables it.
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
FALLBACK_MODEL = os.getenv("FALLBACK_MODEL", "gemma3:4b").strip()
FALLBACK_LABEL = os.getenv("FALLBACK_LABEL", "Gemma 3")
# The browser gives up on a chat reply after 180 s (RAG_TIMEOUT_MS in the frontend's
# ChatPage.jsx). Gemini (60 s) plus the fallback (90 s) leaves 30 s for retrieval, so keep
# GEMINI_TIMEOUT_S + FALLBACK_TIMEOUT_S well under 180 when changing either.
FALLBACK_TIMEOUT_S = float(os.getenv("FALLBACK_TIMEOUT_S", "90"))

# --- Uploads ---
UPLOAD_EXTENSIONS = (".xlsx", ".xls", ".csv")
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
