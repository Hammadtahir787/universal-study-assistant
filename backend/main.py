"""
FastAPI Application — main.py

Entry point for the LMS AI Study Assistant backend.
Sets up CORS, mounts routers, and provides a health endpoint.
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from routers import extract, quiz, chat
from services import cache

# ─── Logging ───

logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("lms-assistant")


# ─── Lifespan ───

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown lifecycle hooks."""
    logger.info("🚀 LMS AI Study Assistant backend starting...")
    logger.info(f"   Debug mode: {settings.debug}")

    # Log available LLM providers
    providers = []
    if settings.groq_api_key:
        providers.append("Groq")
    if settings.google_api_key:
        providers.append("Gemini")
    if settings.openai_api_key:
        providers.append("OpenAI")
    if settings.anthropic_api_key:
        providers.append("Anthropic")
    logger.info(f"   LLM providers: {', '.join(providers) if providers else 'NONE — add API keys to .env!'}")

    yield

    # Shutdown
    logger.info("Shutting down...")
    if cache.redis_client:
        await cache.redis_client.close()


# ─── App ───

app = FastAPI(
    title="Universal LMS AI Study Assistant",
    description="Backend API for AI-powered study tools — summaries, quizzes, and chat.",
    version="1.0.0",
    lifespan=lifespan,
)

# ─── CORS ───

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Chrome extension origin varies
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Routers ───

app.include_router(extract.router, prefix="/api", tags=["Extract"])
app.include_router(quiz.router, prefix="/api", tags=["Quiz"])
app.include_router(chat.router, prefix="/api", tags=["Chat"])


# ─── Health Check ───

@app.get("/health", tags=["System"])
async def health_check():
    """Health check endpoint for the Chrome extension."""
    return {
        "status": "ok",
        "version": "1.0.0",
        "providers_configured": sum([
            bool(settings.groq_api_key),
            bool(settings.google_api_key),
            bool(settings.openai_api_key),
            bool(settings.anthropic_api_key),
        ]),
    }


# ─── Run ───

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.debug,
    )
