"""Pydantic schemas shared across the API and orchestrator."""
from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class Provider(str, Enum):
    openai = "openai"
    anthropic = "anthropic"
    gemini = "gemini"


class AgentRole(str, Enum):
    writer = "writer"
    iterator = "iterator"
    critic = "critic"
    finalizer = "finalizer"


class FlowMode(str, Enum):
    sequential = "sequential"
    loops = "loops"
    user_in_loop = "user_in_loop"


class AgentConfig(BaseModel):
    role: AgentRole
    provider: Provider
    model: str
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)


DEFAULT_AGENTS: list[AgentConfig] = [
    AgentConfig(role=AgentRole.writer, provider=Provider.openai, model="gpt-4o", temperature=0.7),
    AgentConfig(role=AgentRole.iterator, provider=Provider.anthropic, model="claude-sonnet-4-5", temperature=0.8),
    AgentConfig(role=AgentRole.critic, provider=Provider.openai, model="gpt-4o", temperature=0.4),
    AgentConfig(role=AgentRole.finalizer, provider=Provider.gemini, model="gemini-2.5-pro", temperature=0.5),
]


class RunRequest(BaseModel):
    seed_idea: str = Field(..., min_length=3, description="Your raw idea / seed prompt.")
    mode: FlowMode = FlowMode.sequential
    iteration_rounds: int = Field(default=2, ge=1, le=6, description="How many Writer<->Iterator turns.")
    max_critic_loops: int = Field(default=1, ge=0, le=4, description="Critic->Iterator loops (loops mode only).")
    agents: list[AgentConfig] | None = None


class ContinueRequest(BaseModel):
    """User-in-loop: ack/edit a completed stage and continue."""
    session_id: str
    user_note: str | None = None
    user_edit: str | None = None  # optional content override for the just-finished stage


# --- SSE event protocol --------------------------------------------------------

EventType = Literal[
    "session",       # session_id assigned
    "stage_start",   # an agent is about to speak
    "token",         # streamed token chunk from the current agent
    "stage_end",     # an agent finished; final message included
    "awaiting_user", # user-in-loop pause point
    "final",         # finalizer output
    "error",         # something went wrong
    "done",          # stream terminated normally
]


class SSEEvent(BaseModel):
    type: EventType
    data: dict


class StageStart(BaseModel):
    stage_id: str
    role: AgentRole
    provider: Provider
    model: str
    label: str  # human-readable label shown in UI, e.g. "Iterator — round 2"


class TokenChunk(BaseModel):
    stage_id: str
    delta: str


class StageEnd(BaseModel):
    stage_id: str
    role: AgentRole
    content: str
