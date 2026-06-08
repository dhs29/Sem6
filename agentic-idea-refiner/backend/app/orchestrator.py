"""Coordinates the 4 agents through the chosen flow mode and streams progress.

The orchestrator emits typed SSE events (see app.models.SSEEvent). The FastAPI
route just relays them to the client.

Flow modes:
  - sequential:   Writer -> (Iterator <-> Writer) xN -> Critic -> Finalizer
  - loops:        sequential, then Critic feedback re-enters Iterator up to
                  `max_critic_loops` times before the Finalizer.
  - user_in_loop: pauses after each agent and waits for the user to ack/continue.
"""
from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass, field
from typing import AsyncIterator

from app.agents.prompts import AGENT_LABELS, SYSTEM_PROMPTS
from app.models import (
    AgentConfig,
    AgentRole,
    DEFAULT_AGENTS,
    FlowMode,
    Provider,
    RunRequest,
    SSEEvent,
)
from app.providers import Message, get_provider


# --- in-memory session store (single-process; fine for local use) -------------


@dataclass
class TranscriptEntry:
    stage_id: str
    role: AgentRole
    label: str
    content: str


@dataclass
class Session:
    id: str
    request: RunRequest
    agents: dict[AgentRole, AgentConfig]
    transcript: list[TranscriptEntry] = field(default_factory=list)
    # Used in user_in_loop mode to gate progress between stages.
    continue_event: asyncio.Event = field(default_factory=asyncio.Event)
    last_user_note: str | None = None
    last_user_edit: str | None = None
    cancelled: bool = False


SESSIONS: dict[str, Session] = {}


def _agents_by_role(configs: list[AgentConfig]) -> dict[AgentRole, AgentConfig]:
    return {c.role: c for c in configs}


def make_session(req: RunRequest) -> Session:
    configs = req.agents or DEFAULT_AGENTS
    sess = Session(
        id=uuid.uuid4().hex[:12],
        request=req,
        agents=_agents_by_role(configs),
    )
    SESSIONS[sess.id] = sess
    return sess


def continue_session(session_id: str, note: str | None, edit: str | None) -> bool:
    sess = SESSIONS.get(session_id)
    if not sess:
        return False
    sess.last_user_note = note
    sess.last_user_edit = edit
    sess.continue_event.set()
    return True


def cancel_session(session_id: str) -> None:
    sess = SESSIONS.get(session_id)
    if sess:
        sess.cancelled = True
        sess.continue_event.set()


# --- stage execution -----------------------------------------------------------


def _event(type_: str, data: dict) -> SSEEvent:
    return SSEEvent(type=type_, data=data)  # type: ignore[arg-type]


async def _run_stage(
    sess: Session,
    role: AgentRole,
    label: str,
    user_content: str,
    history_msgs: list[Message] | None = None,
) -> AsyncIterator[SSEEvent]:
    """Run a single agent stage, streaming token events. Returns final content via
    the trailing stage_end event. Stores result in sess.transcript."""
    cfg = sess.agents[role]
    stage_id = uuid.uuid4().hex[:10]

    yield _event(
        "stage_start",
        {
            "stage_id": stage_id,
            "role": role.value,
            "provider": cfg.provider.value,
            "model": cfg.model,
            "label": label,
        },
    )

    system_prompt = SYSTEM_PROMPTS[role]
    messages: list[Message] = [Message(role="system", content=system_prompt)]
    if history_msgs:
        messages.extend(history_msgs)
    messages.append(Message(role="user", content=user_content))

    try:
        provider = get_provider(cfg.provider)
    except Exception as exc:  # noqa: BLE001 — missing API key etc.
        sess.cancelled = True
        yield _event(
            "error",
            {"stage_id": stage_id, "role": role.value, "message": str(exc)},
        )
        return

    chunks: list[str] = []
    try:
        async for delta in provider.stream(
            model=cfg.model,
            messages=messages,
            temperature=cfg.temperature,
        ):
            if sess.cancelled:
                break
            chunks.append(delta)
            yield _event("token", {"stage_id": stage_id, "delta": delta})
    except Exception as exc:  # noqa: BLE001
        sess.cancelled = True
        yield _event(
            "error",
            {"stage_id": stage_id, "role": role.value, "message": str(exc)},
        )
        return

    content = "".join(chunks).strip()
    sess.transcript.append(TranscriptEntry(stage_id, role, label, content))

    yield _event(
        "stage_end",
        {"stage_id": stage_id, "role": role.value, "label": label, "content": content},
    )


async def _maybe_pause_for_user(sess: Session, after_label: str) -> AsyncIterator[SSEEvent]:
    """In user_in_loop mode, wait for the client to call /api/continue."""
    if sess.request.mode is not FlowMode.user_in_loop:
        return
    sess.continue_event.clear()
    sess.last_user_note = None
    sess.last_user_edit = None
    yield _event("awaiting_user", {"after": after_label})
    await sess.continue_event.wait()
    if sess.last_user_edit and sess.transcript:
        # Replace the last stage's content with the user's edit.
        sess.transcript[-1].content = sess.last_user_edit


def _seed_context(seed: str) -> str:
    return f"The user's seed idea:\n\n\"\"\"\n{seed.strip()}\n\"\"\""


def _writer_input(seed: str) -> str:
    return f"{_seed_context(seed)}\n\nWrite the structured first draft now."


def _iterator_input(seed: str, latest_writer_draft: str, round_num: int, total: int) -> str:
    return (
        f"{_seed_context(seed)}\n\n"
        f"Latest WRITER draft (round {round_num} of {total}):\n\n"
        f"---\n{latest_writer_draft}\n---\n\n"
        "Push it forward as instructed."
    )


def _writer_revision_input(
    seed: str, prior_draft: str, iterator_feedback: str, round_num: int
) -> str:
    return (
        f"{_seed_context(seed)}\n\n"
        f"Your previous draft:\n\n---\n{prior_draft}\n---\n\n"
        f"The Iterator's response (round {round_num}):\n\n"
        f"---\n{iterator_feedback}\n---\n\n"
        "Produce a revised draft that incorporates the Iterator's improvements. "
        "Keep the same section structure. Be tighter and more specific."
    )


def _critic_input(seed: str, latest_draft: str) -> str:
    return (
        f"{_seed_context(seed)}\n\n"
        f"Current refined idea:\n\n---\n{latest_draft}\n---\n\n"
        "Pressure-test it now."
    )


def _critic_loop_input(seed: str, latest_draft: str, critic_notes: str) -> str:
    return (
        f"{_seed_context(seed)}\n\n"
        f"Current draft:\n\n---\n{latest_draft}\n---\n\n"
        f"Critic's notes to address:\n\n---\n{critic_notes}\n---\n\n"
        "Produce a revised draft that addresses the critique where possible and "
        "acknowledges what can't be resolved yet."
    )


def _finalizer_input(seed: str, transcript: list[TranscriptEntry]) -> str:
    history = "\n\n".join(
        f"## {entry.label} ({entry.role.value})\n{entry.content}" for entry in transcript
    )
    return (
        f"{_seed_context(seed)}\n\n"
        f"Full transcript of the prior agents:\n\n{history}\n\n"
        "Produce the final idea document now."
    )


def _latest_writer_draft(sess: Session) -> str:
    for entry in reversed(sess.transcript):
        if entry.role is AgentRole.writer:
            return entry.content
    return ""


# --- main orchestration coroutine ---------------------------------------------


async def run_flow(sess: Session) -> AsyncIterator[SSEEvent]:
    """Top-level flow. Yields SSE events for the entire run."""
    yield _event("session", {"session_id": sess.id})

    seed = sess.request.seed_idea
    rounds = sess.request.iteration_rounds

    # Stage 1: Writer (initial draft)
    async for ev in _run_stage(
        sess, AgentRole.writer, "Writer — initial draft", _writer_input(seed)
    ):
        yield ev
    if sess.cancelled:
        return
    async for ev in _maybe_pause_for_user(sess, "Writer — initial draft"):
        yield ev
    if sess.cancelled:
        return

    # Stage 2: Iterator <-> Writer dialogue
    for r in range(1, rounds + 1):
        latest_draft = _latest_writer_draft(sess)

        async for ev in _run_stage(
            sess,
            AgentRole.iterator,
            f"Iterator — round {r}",
            _iterator_input(seed, latest_draft, r, rounds),
        ):
            yield ev
        if sess.cancelled:
            return
        async for ev in _maybe_pause_for_user(sess, f"Iterator — round {r}"):
            yield ev
        if sess.cancelled:
            return

        iterator_feedback = sess.transcript[-1].content
        async for ev in _run_stage(
            sess,
            AgentRole.writer,
            f"Writer — revision {r}",
            _writer_revision_input(seed, latest_draft, iterator_feedback, r),
        ):
            yield ev
        if sess.cancelled:
            return
        async for ev in _maybe_pause_for_user(sess, f"Writer — revision {r}"):
            yield ev
        if sess.cancelled:
            return

    # Stage 3: Critic
    latest_draft = _latest_writer_draft(sess)
    async for ev in _run_stage(
        sess, AgentRole.critic, "Critic — pressure test", _critic_input(seed, latest_draft)
    ):
        yield ev
    if sess.cancelled:
        return
    async for ev in _maybe_pause_for_user(sess, "Critic — pressure test"):
        yield ev
    if sess.cancelled:
        return

    # Optional: critic loops (loops mode)
    if sess.request.mode is FlowMode.loops and sess.request.max_critic_loops > 0:
        for loop_i in range(1, sess.request.max_critic_loops + 1):
            critic_notes = sess.transcript[-1].content
            current_draft = _latest_writer_draft(sess)
            async for ev in _run_stage(
                sess,
                AgentRole.writer,
                f"Writer — addressing critique (loop {loop_i})",
                _critic_loop_input(seed, current_draft, critic_notes),
            ):
                yield ev
            if sess.cancelled:
                return
            new_draft = sess.transcript[-1].content
            async for ev in _run_stage(
                sess,
                AgentRole.critic,
                f"Critic — re-review (loop {loop_i})",
                _critic_input(seed, new_draft),
            ):
                yield ev
            if sess.cancelled:
                return

    # Stage 4: Finalizer
    async for ev in _run_stage(
        sess,
        AgentRole.finalizer,
        "Finalizer — final idea",
        _finalizer_input(seed, list(sess.transcript)),
    ):
        yield ev
    if sess.cancelled:
        return

    final_content = sess.transcript[-1].content
    yield _event("final", {"content": final_content})
    yield _event("done", {})


__all__ = [
    "Session",
    "cancel_session",
    "continue_session",
    "make_session",
    "run_flow",
]
