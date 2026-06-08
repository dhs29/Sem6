"""Google Gemini streaming provider (google-genai SDK, native async)."""
from __future__ import annotations

from typing import AsyncIterator

from google import genai
from google.genai import types as genai_types

from app.config import settings

from .base import Message


class GeminiProvider:
    def __init__(self) -> None:
        if not settings.google_api_key:
            raise RuntimeError(
                "GOOGLE_API_KEY is not set. Add it to .env to use Gemini agents."
            )
        self._client = genai.Client(api_key=settings.google_api_key)

    async def stream(
        self,
        model: str,
        messages: list[Message],
        temperature: float = 0.7,
        max_tokens: int = 2048,
    ) -> AsyncIterator[str]:
        system_parts = [m.content for m in messages if m.role == "system"]
        contents: list[genai_types.Content] = []
        for m in messages:
            if m.role == "system":
                continue
            role = "user" if m.role == "user" else "model"
            contents.append(
                genai_types.Content(
                    role=role,
                    parts=[genai_types.Part.from_text(text=m.content)],
                )
            )

        config = genai_types.GenerateContentConfig(
            temperature=temperature,
            max_output_tokens=max_tokens,
            system_instruction=("\n\n".join(system_parts) if system_parts else None),
        )

        async for chunk in await self._client.aio.models.generate_content_stream(
            model=model, contents=contents, config=config
        ):
            text = getattr(chunk, "text", None)
            if text:
                yield text
