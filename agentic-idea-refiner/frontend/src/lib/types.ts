export type AgentRole = "writer" | "iterator" | "critic" | "finalizer";
export type Provider = "openai" | "anthropic" | "gemini" | "cursor";
export type FlowMode = "sequential" | "loops" | "user_in_loop";

export interface AgentConfig {
  role: AgentRole;
  provider?: Provider;       // optional — TS backend ignores it, Python backend uses it
  model: string;
  temperature?: number;      // Python backend only
  thinking?: "low" | "medium" | "high"; // TS/Cursor backend only
}

export interface RunRequest {
  seed_idea: string;
  mode: FlowMode;
  iteration_rounds: number;
  max_critic_loops: number;
  agents?: AgentConfig[];
}

export interface Stage {
  stage_id: string;
  role: AgentRole;
  label: string;
  provider?: Provider;
  model?: string;
  content: string;
  streaming: boolean;
  done: boolean;
  error?: string;
  startedAt: number;
}

export interface HealthResponse {
  status: string;
  providers: {
    openai?: boolean;
    anthropic?: boolean;
    gemini?: boolean;
    cursor?: boolean;
  };
}

export interface DefaultsResponse {
  agents: AgentConfig[];
  providers: Provider[];
  suggested_models: Partial<Record<Provider, string[]>>;
}
