/**
 * Coordinates the 4 agents through the chosen flow mode and yields typed SSE
 * events. Mirrors the Python orchestrator's behavior 1:1 so the same frontend
 * can consume either backend.
 */
import { randomBytes } from "node:crypto";

import { runStage } from "./cursor-runner.js";
import {
  AGENT_LABELS,
  REFINE_PROMPT,
  buildRefineUserPrompt,
} from "./prompts.js";
import {
  DEFAULT_AGENTS,
  type AgentConfig,
  type AgentRole,
  type RefineRequest,
  type RunRequest,
  type SSEEvent,
  type TranscriptEntry,
} from "./types.js";

interface Session {
  id: string;
  request: RunRequest;
  agents: Record<AgentRole, AgentConfig>;
  transcript: TranscriptEntry[];
  cancelled: boolean;
  abortFlag: { aborted: boolean };
  awaitingResolver: ((v: { note?: string; edit?: string }) => void) | null;
}

const SESSIONS = new Map<string, Session>();

const id = (n = 6) => randomBytes(n).toString("hex");

function agentsByRole(list: AgentConfig[]): Record<AgentRole, AgentConfig> {
  const out = {} as Record<AgentRole, AgentConfig>;
  for (const a of list) out[a.role] = a;
  return out;
}

export function makeSession(req: RunRequest): Session {
  const list = req.agents && req.agents.length === 4 ? req.agents : DEFAULT_AGENTS;
  const sess: Session = {
    id: id(6),
    request: req,
    agents: agentsByRole(list),
    transcript: [],
    cancelled: false,
    abortFlag: { aborted: false },
    awaitingResolver: null,
  };
  SESSIONS.set(sess.id, sess);
  return sess;
}

export function continueSession(
  sessionId: string,
  note?: string | null,
  edit?: string | null
): boolean {
  const s = SESSIONS.get(sessionId);
  if (!s || !s.awaitingResolver) return false;
  const r = s.awaitingResolver;
  s.awaitingResolver = null;
  r({ note: note ?? undefined, edit: edit ?? undefined });
  return true;
}

export function cancelSession(sessionId: string): void {
  const s = SESSIONS.get(sessionId);
  if (!s) return;
  s.cancelled = true;
  s.abortFlag.aborted = true;
  if (s.awaitingResolver) {
    const r = s.awaitingResolver;
    s.awaitingResolver = null;
    r({});
  }
}

const ev = (type: SSEEvent["type"], data: Record<string, unknown>): SSEEvent => ({
  type,
  data,
});

// ----- prompt builders --------------------------------------------------------

const seedContext = (seed: string) =>
  `The user's seed idea:\n\n"""\n${seed.trim()}\n"""`;

const writerInput = (seed: string) =>
  `${seedContext(seed)}\n\nWrite the structured first draft now.`;

const iteratorInput = (
  seed: string,
  latestDraft: string,
  round: number,
  total: number
) =>
  `${seedContext(seed)}\n\nLatest WRITER draft (round ${round} of ${total}):\n\n---\n${latestDraft}\n---\n\nPush it forward as instructed.`;

const writerRevisionInput = (
  seed: string,
  priorDraft: string,
  iteratorFeedback: string,
  round: number
) =>
  `${seedContext(seed)}\n\nYour previous draft:\n\n---\n${priorDraft}\n---\n\nThe Iterator's response (round ${round}):\n\n---\n${iteratorFeedback}\n---\n\nProduce a revised draft that incorporates the Iterator's improvements. Keep the same section structure. Be tighter and more specific.`;

const criticInput = (seed: string, latestDraft: string) =>
  `${seedContext(seed)}\n\nCurrent refined idea:\n\n---\n${latestDraft}\n---\n\nPressure-test it now.`;

const criticLoopInput = (
  seed: string,
  latestDraft: string,
  criticNotes: string
) =>
  `${seedContext(seed)}\n\nCurrent draft:\n\n---\n${latestDraft}\n---\n\nCritic's notes to address:\n\n---\n${criticNotes}\n---\n\nProduce a revised draft that addresses the critique where possible and acknowledges what can't be resolved yet.`;

const finalizerInput = (seed: string, transcript: TranscriptEntry[]) => {
  const history = transcript
    .map((e) => `## ${e.label} (${e.role})\n${e.content}`)
    .join("\n\n");
  return `${seedContext(seed)}\n\nFull transcript of the prior agents:\n\n${history}\n\nProduce the final idea document now.`;
};

function latestWriterDraft(sess: Session): string {
  for (let i = sess.transcript.length - 1; i >= 0; i--) {
    if (sess.transcript[i].role === "writer") return sess.transcript[i].content;
  }
  return "";
}

// ----- single-stage helper ----------------------------------------------------

async function* streamStage(
  sess: Session,
  role: AgentRole,
  label: string,
  userPrompt: string,
  systemPromptOverride?: string
): AsyncGenerator<SSEEvent> {
  const cfg = sess.agents[role];
  const stageId = id(5);

  yield ev("stage_start", {
    stage_id: stageId,
    role,
    provider: "cursor",
    model: cfg.model,
    label,
  });

  // We need to push token events from the SDK's onDelta callback into our
  // async generator. The simplest way is a tiny queue.
  const queue: SSEEvent[] = [];
  let waiter: (() => void) | null = null;
  const push = (e: SSEEvent) => {
    queue.push(e);
    if (waiter) {
      const w = waiter;
      waiter = null;
      w();
    }
  };

  let done = false;
  let stageError: Error | null = null;
  let finalContent = "";

  const stagePromise = runStage({
    role,
    config: cfg,
    userPrompt,
    systemPromptOverride,
    abort: sess.abortFlag,
    onDelta: (text) => {
      push(ev("token", { stage_id: stageId, delta: text }));
    },
  }).then(
    (res) => {
      finalContent = res.content;
    },
    (err: unknown) => {
      stageError = err instanceof Error ? err : new Error(String(err));
    }
  ).finally(() => {
    done = true;
    if (waiter) {
      const w = waiter;
      waiter = null;
      w();
    }
  });

  while (!done || queue.length > 0) {
    while (queue.length > 0) {
      yield queue.shift()!;
    }
    if (done) break;
    await new Promise<void>((res) => {
      waiter = res;
    });
  }

  await stagePromise;

  if (stageError) {
    sess.cancelled = true;
    yield ev("error", {
      stage_id: stageId,
      role,
      message: (stageError as Error).message,
    });
    return;
  }

  sess.transcript.push({
    stage_id: stageId,
    role,
    label,
    content: finalContent,
  });

  yield ev("stage_end", {
    stage_id: stageId,
    role,
    label,
    content: finalContent,
  });
}

async function* maybePauseForUser(
  sess: Session,
  afterLabel: string
): AsyncGenerator<SSEEvent> {
  if (sess.request.mode !== "user_in_loop") return;
  yield ev("awaiting_user", { after: afterLabel });
  const choice = await new Promise<{ note?: string; edit?: string }>((resolve) => {
    sess.awaitingResolver = resolve;
  });
  if (choice.edit && sess.transcript.length > 0) {
    sess.transcript[sess.transcript.length - 1].content = choice.edit;
  }
  // user_note is informational only — currently we do not inject it; could be
  // wired into the next agent's prompt later. Available on sess if needed.
  void choice.note;
}

// ----- top-level flow ---------------------------------------------------------

export async function* runFlow(sess: Session): AsyncGenerator<SSEEvent> {
  yield ev("session", { session_id: sess.id });

  const seed = sess.request.seed_idea;
  const rounds = sess.request.iteration_rounds;

  // 1. Writer (initial draft)
  yield* streamStage(sess, "writer", "Writer — initial draft", writerInput(seed));
  if (sess.cancelled) return;
  yield* maybePauseForUser(sess, "Writer — initial draft");
  if (sess.cancelled) return;

  // 2. Iterator ⇄ Writer dialogue
  for (let r = 1; r <= rounds; r++) {
    const draft = latestWriterDraft(sess);

    yield* streamStage(
      sess,
      "iterator",
      `Iterator — round ${r}`,
      iteratorInput(seed, draft, r, rounds)
    );
    if (sess.cancelled) return;
    yield* maybePauseForUser(sess, `Iterator — round ${r}`);
    if (sess.cancelled) return;

    const iteratorFeedback = sess.transcript[sess.transcript.length - 1].content;
    yield* streamStage(
      sess,
      "writer",
      `Writer — revision ${r}`,
      writerRevisionInput(seed, draft, iteratorFeedback, r)
    );
    if (sess.cancelled) return;
    yield* maybePauseForUser(sess, `Writer — revision ${r}`);
    if (sess.cancelled) return;
  }

  // 3. Critic
  const draftForCritic = latestWriterDraft(sess);
  yield* streamStage(
    sess,
    "critic",
    "Critic — pressure test",
    criticInput(seed, draftForCritic)
  );
  if (sess.cancelled) return;
  yield* maybePauseForUser(sess, "Critic — pressure test");
  if (sess.cancelled) return;

  // 3a. Optional critic loops (loops mode)
  if (sess.request.mode === "loops" && sess.request.max_critic_loops > 0) {
    for (let i = 1; i <= sess.request.max_critic_loops; i++) {
      const criticNotes = sess.transcript[sess.transcript.length - 1].content;
      const currentDraft = latestWriterDraft(sess);
      yield* streamStage(
        sess,
        "writer",
        `Writer — addressing critique (loop ${i})`,
        criticLoopInput(seed, currentDraft, criticNotes)
      );
      if (sess.cancelled) return;

      const newDraft = sess.transcript[sess.transcript.length - 1].content;
      yield* streamStage(
        sess,
        "critic",
        `Critic — re-review (loop ${i})`,
        criticInput(seed, newDraft)
      );
      if (sess.cancelled) return;
    }
  }

  // 4. Finalizer
  yield* streamStage(
    sess,
    "finalizer",
    "Finalizer — final idea",
    finalizerInput(seed, [...sess.transcript])
  );
  if (sess.cancelled) return;

  const final = sess.transcript[sess.transcript.length - 1].content;
  yield ev("final", { content: final });
  yield ev("done", {});
}

// ----- refine flow (post-finalize update of an idea) --------------------------

export function makeRefineSession(req: RefineRequest): Session {
  const finalizerAgent: AgentConfig = {
    role: "finalizer",
    model: req.model ?? DEFAULT_AGENTS.find((a) => a.role === "finalizer")!.model,
    thinking: req.thinking ?? "medium",
  };
  // Other roles are still required by the Session type even though the
  // refine flow only invokes the finalizer; we wire them to the same model.
  const synth = (role: AgentRole): AgentConfig => ({ ...finalizerAgent, role });

  const sess: Session = {
    id: id(6),
    request: {
      seed_idea: req.user_request,
      mode: "sequential",
      iteration_rounds: 1,
      max_critic_loops: 0,
    },
    agents: {
      writer: synth("writer"),
      iterator: synth("iterator"),
      critic: synth("critic"),
      finalizer: finalizerAgent,
    },
    transcript: [],
    cancelled: false,
    abortFlag: { aborted: false },
    awaitingResolver: null,
  };
  SESSIONS.set(sess.id, sess);
  return sess;
}

export async function* runRefineFlow(
  sess: Session,
  req: RefineRequest
): AsyncGenerator<SSEEvent> {
  yield ev("session", { session_id: sess.id });

  yield* streamStage(
    sess,
    "finalizer",
    "Finalizer — refining idea",
    buildRefineUserPrompt(req.current_idea, req.user_request),
    REFINE_PROMPT
  );
  if (sess.cancelled) return;

  const final = sess.transcript[sess.transcript.length - 1].content;
  yield ev("final", { content: final });
  yield ev("done", {});
}

// Re-export labels so the route module can use them if needed.
export { AGENT_LABELS };
