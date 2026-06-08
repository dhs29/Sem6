"""Anthropic (Claude) streaming provider."""
from __future__ import annotations

from typing import AsyncIterator

from anthropic import AsyncAnthropic

from app.config import settings

from .base import Message


class AnthropicProvider:
    def __init__(self) -> None:
        if not settings.anthropic_api_key:
            raise RuntimeError(
                "ANTHROPIC_API_KEY is not set. Add it to .env to use Anthropic agents."
            )
        self._client = AsyncAnthropic(api_key=settings.anthropic_api_key)

    async def stream(
        self,
        model: str,
        messages: list[Message],
        temperature: float = 0.7,
        max_tokens: int = 2048,
    ) -> AsyncIterator[str]:
        # Anthropic separates system messages from the conversation list.
        system_parts = [m.content for m in messages if m.role == "system"]
        convo = [
            {"role": m.role, "content": m.content}
            for m in messages
            if m.role in ("user", "assistant")
        ]
        system_prompt = "\n\n".join(system_parts) if system_parts else None

        kwargs: dict = {
            "model": model,
            "messages": convo,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if system_prompt:
            kwargs["system"] = system_prompt

        async with self._client.messages.stream(**kwargs) as stream:
            async for text in stream.text_stream:
                if text:
                    yield text
