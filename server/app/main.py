"""FastAPI application: middleware, routers, and startup.

Run from server/:  uvicorn app.main:app --reload
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .api import chat, financials, health, history, pairs, uploads
from .security import SecurityMiddleware
from .services import knowledge_base

logging.basicConfig(
    level=config.LOG_LEVEL,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    config.HISTORY_DIR.mkdir(parents=True, exist_ok=True)
    config.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    knowledge_base.load()  # build the retrieval index before the first request
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Alchemy", lifespan=lifespan)

    app.add_middleware(SecurityMiddleware)
    # Browsers reject Access-Control-Allow-Credentials=true with Allow-Origin=*; only
    # allow credentials when an explicit origin list is configured. Retry-After is exposed
    # so a frontend on another origin can read how long a rate limit lasts.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.CORS_ORIGINS,
        allow_credentials=config.CORS_ORIGINS != ["*"],
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Retry-After"],
    )

    for module in (chat, pairs, financials, uploads, history, health):
        app.include_router(module.router)
    return app


app = create_app()
