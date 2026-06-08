"""LLM provider implementations with a unified async streaming interface."""
from __future__ import annotations

from app.models import Provider

from .anthropic_provider import AnthropicProvider
from .base import LLMProvider, Message
from .gemini_provider import GeminiProvider
from .openai_provider import OpenAIProvider

__all__ = ["LLMProvider", "Message", "get_provider"]


def get_provider(provider: Provider) -> LLMProvider:
    if provider is Provider.openai:
        return OpenAIProvider()
    if provider is Provider.anthropic:
        return AnthropicProvider()
    if provider is Provider.gemini:
        return GeminiProvider()
    raise ValueError(f"Unknown provider: {provider}")
