/**
 * Thin wrapper around @cursor/sdk that turns a single "agent stage" into a
 * streaming text response.
 *
 * Each call creates a Cursor Agent in plan mode (so the agent does not edit
 * files), pointed at an empty scratch dir, sends the prompt, streams text
 * deltas back via the supplied callback, then disposes the agent.
 */
import {
  Agent,
  Cursor,
  CursorAgentError,
  type ModelSelection,
} from "@cursor/sdk";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { settings } from "./config.js";
import { SYSTEM_PROMPTS } from "./prompts.js";
import type { AgentConfig, AgentRole } from "./types.js";

export interface RunStageOptions {
  role: AgentRole;
  config: AgentConfig;
  userPrompt: string;
  /** Override the role's default system prompt. Used by the refine endpoint. */
  systemPromptOverride?: string;
  onDelta: (text: string) => void;
  abort: { aborted: boolean };
}

export interface RunStageResult {
  content: string;
}

function buildModelSelection(cfg: AgentConfig): ModelSelection {
  if (cfg.thinking) {
    return {
      id: cfg.model,
      params: [{ id: "thinking", value: cfg.thinking }],
    };
  }
  return { id: cfg.model };
}

function ensureApiKey(): string {
  if (!settings.cursorApiKey) {
    throw new Error(
      "CURSOR_API_KEY is not set. Get one at https://cursor.com/dashboard and put it in .env."
    );
  }
  return settings.cursorApiKey;
}

export async function runStage(opts: RunStageOptions): Promise<RunStageResult> {
  const apiKey = ensureApiKey();
  const systemPrompt = opts.systemPromptOverride ?? SYSTEM_PROMPTS[opts.role];

  // We give every stage its own ephemeral cwd so the agent can't see or touch
  // anything else on disk. Plan mode is the belt-and-suspenders on top of that.
  const scratch = await mkdtemp(join(tmpdir(), "idea-agent-"));

  let collected = "";
  let agent: Awaited<ReturnType<typeof Agent.create>> | null = null;

  try {
    agent = await Agent.create({
      apiKey,
      model: buildModelSelection(opts.config),
      mode: "plan",
      local: { cwd: scratch, settingSources: [] },
    });

    const fullPrompt = `${systemPrompt}\n\n---\n\n${opts.userPrompt}`;

    const run = await agent.send(fullPrompt, {
      onDelta: ({ update }) => {
        if (opts.abort.aborted) return;
        if (update.type === "text-delta" && update.text) {
          collected += update.text;
          opts.onDelta(update.text);
        }
      },
    });

    const result = await run.wait();

    if (result.status === "error") {
      throw new Error(`Agent run failed (run id ${result.id}).`);
    }
    if (result.status === "cancelled") {
      // Surface partial output if we have any; otherwise empty.
      return { content: collected.trim() };
    }

    // If onDelta didn't fire for this model, fall back to the final result text
    // or the conversation transcript.
    if (!collected.trim() && result.result) {
      collected = result.result;
      opts.onDelta(result.result);
    }
    if (!collected.trim() && run.supports("conversation")) {
      try {
        const convo = await run.conversation();
        for (const step of convo ?? []) {
          if (step.type === "assistantMessage" && step.message.text) {
            collected += step.message.text;
            opts.onDelta(step.message.text);
          }
        }
      } catch {
        // best-effort only
      }
    }

    return { content: collected.trim() };
  } catch (err) {
    if (err instanceof CursorAgentError) {
      throw new Error(
        `Cursor SDK startup error: ${err.message}${err.isRetryable ? " (retryable)" : ""}`
      );
    }
    throw err;
  } finally {
    if (agent) {
      try {
        await agent[Symbol.asyncDispose]();
      } catch {
        // ignore disposal errors
      }
    }
    try {
      await rm(scratch, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Best-effort list of model IDs the caller has access to. Returns null on failure
 * so the UI can fall back to its built-in suggestions.
 */
export async function listModels(): Promise<string[] | null> {
  if (!settings.cursorApiKey) return null;
  try {
    const models = await Cursor.models.list({ apiKey: settings.cursorApiKey });
    return models.map((m) => m.id);
  } catch {
    return null;
  }
}
