import { z } from "zod";

export const AgentRole = z.enum(["writer", "iterator", "critic", "finalizer"]);
export type AgentRole = z.infer<typeof AgentRole>;

export const FlowMode = z.enum(["sequential", "loops", "user_in_loop"]);
export type FlowMode = z.infer<typeof FlowMode>;

export const AgentConfig = z.object({
  role: AgentRole,
  // Cursor model id, e.g. "composer-2.5", "auto", "gpt-5.5-medium", ...
  model: z.string().min(1),
  // Optional reasoning effort, used as { params: [{ id: "thinking", value }] }.
  thinking: z.enum(["low", "medium", "high"]).optional(),
});
export type AgentConfig = z.infer<typeof AgentConfig>;

export const DEFAULT_AGENTS: AgentConfig[] = [
  { role: "writer",    model: "composer-2.5" },
  { role: "iterator",  model: "composer-2.5" },
  { role: "critic",    model: "composer-2.5", thinking: "high" },
  { role: "finalizer", model: "composer-2.5" },
];

export const RunRequest = z.object({
  seed_idea: z.string().min(3),
  mode: FlowMode.default("sequential"),
  iteration_rounds: z.number().int().min(1).max(6).default(2),
  max_critic_loops: z.number().int().min(0).max(4).default(1),
  agents: z.array(AgentConfig).length(4).optional(),
});
export type RunRequest = z.infer<typeof RunRequest>;

export const ContinueRequest = z.object({
  session_id: z.string(),
  user_note: z.string().nullable().optional(),
  user_edit: z.string().nullable().optional(),
});
export type ContinueRequest = z.infer<typeof ContinueRequest>;

export const RefineRequest = z.object({
  current_idea: z.string().min(3),
  user_request: z.string().min(2),
  model: z.string().optional(),
  thinking: z.enum(["low", "medium", "high"]).optional(),
});
export type RefineRequest = z.infer<typeof RefineRequest>;

// SSE event payload shapes (matches the original Python protocol so the frontend
// doesn't change).
export type SSEEventType =
  | "session"
  | "stage_start"
  | "token"
  | "stage_end"
  | "awaiting_user"
  | "final"
  | "error"
  | "done";

export interface SSEEvent {
  type: SSEEventType;
  data: Record<string, unknown>;
}

export interface TranscriptEntry {
  stage_id: string;
  role: AgentRole;
  label: string;
  content: string;
}
