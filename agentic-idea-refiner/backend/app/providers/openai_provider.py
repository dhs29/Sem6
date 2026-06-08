"""OpenAI streaming provider."""
from __future__ import annotations

from typing import AsyncIterator

from openai import AsyncOpenAI

from app.config import settings

from .base import Message


class OpenAIProvider:
    def __init__(self) -> None:
        if not settings.openai_api_key:
            raise RuntimeError(
                "OPENAI_API_KEY is not set. Add it to .env to use OpenAI agents."
            )
        self._client = AsyncOpenAI(api_key=settings.openai_api_key)

    async def stream(
        self,
        model: str,
        messages: list[Message],
        temperature: float = 0.7,
        max_tokens: int = 2048,
    ) -> AsyncIterator[str]:
        payload = [{"role": m.role, "content": m.content} for m in messages]
        # NOTE: o1/o3 reasoning models reject `temperature` and `max_tokens`.
        is_reasoning = model.startswith(("o1", "o3"))
        kwargs: dict = {"model": model, "messages": payload, "stream": True}
        if not is_reasoning:
            kwargs["temperature"] = temperature
            kwargs["max_tokens"] = max_tokens

        stream = await self._client.chat.completions.create(**kwargs)
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta
