"""
LLM Router — services/llm_router.py

Orchestrates LangChain LLM calls with an automatic failover fallback mechanism.
If a provider hits rate limits or goes offline, it seamlessly falls back to the next one.
"""

import logging
from typing import List

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_openai import ChatOpenAI
from langchain_anthropic import ChatAnthropic
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq

from config import settings

logger = logging.getLogger("lms-assistant.llm_router")


def build_llm_router(json_mode: bool = False) -> BaseChatModel:
    """
    Builds a LangChain chat model with automatic fallbacks based on available API keys.
    Order of preference: Groq -> Gemini -> OpenAI -> Anthropic
    
    Args:
        json_mode: If True, attempts to configure the model to output strict JSON.
    """
    models: List[BaseChatModel] = []
    
    # 1. Groq (Fastest, free tier, great for Llama 3)
    if settings.groq_api_key:
        try:
            model = ChatGroq(
                api_key=settings.groq_api_key,
                model=settings.groq_model,
                temperature=0.2,
                model_kwargs={"response_format": {"type": "json_object"}} if json_mode else {}
            )
            models.append(model)
        except Exception as e:
            logger.warning(f"Failed to init Groq: {e}")

    # 2. Google Gemini
    if settings.google_api_key:
        try:
            model = ChatGoogleGenerativeAI(
                api_key=settings.google_api_key,
                model=settings.gemini_model,
                temperature=0.2,
            )
            models.append(model)
        except Exception as e:
            logger.warning(f"Failed to init Gemini: {e}")

    # 3. OpenAI (GPT-4o mini)
    if settings.openai_api_key:
        try:
            model = ChatOpenAI(
                api_key=settings.openai_api_key,
                model=settings.openai_model,
                temperature=0.2,
                model_kwargs={"response_format": {"type": "json_object"}} if json_mode else {}
            )
            models.append(model)
        except Exception as e:
            logger.warning(f"Failed to init OpenAI: {e}")

    # 4. Anthropic (Claude 3.5 Haiku)
    if settings.anthropic_api_key:
        try:
            model = ChatAnthropic(
                api_key=settings.anthropic_api_key,
                model=settings.anthropic_model,
                temperature=0.2,
            )
            models.append(model)
        except Exception as e:
            logger.warning(f"Failed to init Anthropic: {e}")

    if not models:
        raise ValueError("No LLM API keys configured in .env! Cannot build LLM router.")

    # The first model is the primary. If it fails, it tries the others in order.
    primary = models[0]
    fallbacks = models[1:]
    
    if fallbacks:
        logger.debug(f"LLM Router configured: Primary={primary.__class__.__name__}, Fallbacks={len(fallbacks)}")
        return primary.with_fallbacks(fallbacks)
    
    logger.debug(f"LLM Router configured: Primary={primary.__class__.__name__} (No fallbacks)")
    return primary


# Global instances to avoid rebuilding
json_router = None
text_router = None

def get_router(json_mode: bool = False) -> BaseChatModel:
    global json_router, text_router
    if json_mode:
        if not json_router:
            json_router = build_llm_router(json_mode=True)
        return json_router
    else:
        if not text_router:
            text_router = build_llm_router(json_mode=False)
        return text_router
