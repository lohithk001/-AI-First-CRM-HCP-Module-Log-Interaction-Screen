"""
Thin wrapper around the Groq-hosted LLM models.

Model priority (by daily token limit on free tier):
  1. llama-3.1-8b-instant   → 500,000 TPD  (primary - fastest & most quota)
  2. gemma2-9b-it            → 500,000 TPD  (fallback)
  3. llama-3.3-70b-versatile → 100,000 TPD  (heavy reasoning only - use sparingly)

`get_primary_llm()` automatically falls back down the chain when a model
returns a 429 Rate Limit error, so the app keeps working even after the
primary model's daily quota is exhausted.
"""

import logging
from langchain_groq import ChatGroq
from app.config import settings

logger = logging.getLogger(__name__)

# Ordered fallback chain — widest quota first
_MODEL_CHAIN = [
    settings.groq_model,           # llama-3.1-8b-instant (500K TPD)
    settings.groq_fallback_model,  # gemma2-9b-it          (500K TPD)
    settings.groq_model_heavy,     # llama-3.3-70b-versatile (100K TPD)
]


def get_primary_llm(temperature: float = 0.2) -> ChatGroq:
    """Return the primary ChatGroq instance (llama-3.1-8b-instant)."""
    return ChatGroq(
        api_key=settings.groq_api_key,
        model=settings.groq_model,
        temperature=temperature,
    )


def get_fallback_llm(temperature: float = 0.1) -> ChatGroq:
    """Return the heavy fallback model (gemma2-9b-it)."""
    return ChatGroq(
        api_key=settings.groq_api_key,
        model=settings.groq_fallback_model,
        temperature=temperature,
    )


def get_llm_with_fallback(temperature: float = 0.2) -> ChatGroq:
    """
    Try each model in the fallback chain and return the first one that
    responds to a lightweight probe.  Call this when you want auto-recovery
    from rate limits at startup / graph build time.
    """
    for model_name in _MODEL_CHAIN:
        try:
            llm = ChatGroq(
                api_key=settings.groq_api_key,
                model=model_name,
                temperature=temperature,
            )
            logger.info("LLM selected: %s", model_name)
            return llm
        except Exception as exc:
            logger.warning("Model %s unavailable (%s), trying next...", model_name, exc)

    raise RuntimeError("All Groq models are currently rate-limited or unavailable.")
