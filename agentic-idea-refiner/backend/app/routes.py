"""HTTP + SSE routes."""
from __future__ import annotations

import json
from typing import AsyncIterator

from fastapi import APIRouter, HTTPException
from sse_starlette.sse import EventSourceResponse

from app.config import settings
from app.models import ContinueRequest, DEFAULT_AGENTS, Provider, RunRequest
from app.orchestrator import (
    cancel_session,
    continue_session,
    make_session,
    run_flow,
)

router = APIRouter(prefix="/api")


@router.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "providers": {
            "openai": bool(settings.openai_api_key),
            "anthropic": bool(settings.anthropic_api_key),
            "gemini": bool(settings.google_api_key),
        },
    }


@router.get("/defaults")
async def defaults() -> dict:
    return {
        "agents": [a.model_dump() for a in DEFAULT_AGENTS],
        "providers": [p.value for p in Provider],
        "suggested_models": {
            "openai": ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "o1-mini"],
            "anthropic": [
                "claude-sonnet-4-5",
                "claude-opus-4-1",
                "claude-haiku-4-5",
                "claude-3-5-sonnet-latest",
            ],
            "gemini": ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash"],
        },
    }


@router.post("/run")
async def run(req: RunRequest) -> EventSourceResponse:
    sess = make_session(req)

    async def event_source() -> AsyncIterator[dict]:
        async for ev in run_flow(sess):
            yield {"event": ev.type, "data": json.dumps(ev.data)}

    return EventSourceResponse(event_source(), media_type="text/event-stream")


@router.post("/continue")
async def cont(req: ContinueRequest) -> dict:
    ok = continue_session(req.session_id, req.user_note, req.user_edit)
    if not ok:
        raise HTTPException(status_code=404, detail="session not found")
    return {"ok": True}


@router.post("/cancel")
async def cancel(session_id: str) -> dict:
    cancel_session(session_id)
    return {"ok": True}
