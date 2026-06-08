import { useEffect, useState } from "react";
import type {
  AgentConfig,
  AgentRole,
  DefaultsResponse,
  HealthResponse,
  Provider,
} from "../lib/types";

const ROLE_ORDER: AgentRole[] = ["writer", "iterator", "critic", "finalizer"];
const ROLE_LABEL: Record<AgentRole, string> = {
  writer: "Writer",
  iterator: "Iterator",
  critic: "Critic",
  finalizer: "Finalizer",
};

interface Props {
  agents: AgentConfig[];
  onChange: (agents: AgentConfig[]) => void;
}

export function Settings({ agents, onChange }: Props) {
  const [defaults, setDefaults] = useState<DefaultsResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    fetch("/api/defaults").then((r) => r.json()).then(setDefaults).catch(() => {});
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => {});
  }, []);

  const isCursorBackend =
    (defaults?.providers?.length === 1 && defaults.providers[0] === "cursor") ||
    health?.providers?.cursor !== undefined;

  const update = (role: AgentRole, patch: Partial<AgentConfig>) => {
    onChange(agents.map((a) => (a.role === role ? { ...a, ...patch } : a)));
  };

  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-slate-100">Agent setup</h3>
        {health && (
          <div className="flex items-center gap-2 text-[11px]">
            {isCursorBackend ? (
              <span
                className={`pill ${
                  health.providers.cursor
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-red-500/15 text-red-300"
                }`}
                title={
                  health.providers.cursor
                    ? "CURSOR_API_KEY detected"
                    : "CURSOR_API_KEY missing in .env"
                }
              >
                cursor
              </span>
            ) : (
              (["openai", "anthropic", "gemini"] as Provider[]).map((p) => (
                <span
                  key={p}
                  className={`pill ${
                    health.providers[p]
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-red-500/15 text-red-300"
                  }`}
                  title={
                    health.providers[p]
                      ? "API key configured"
                      : "API key missing in .env"
                  }
                >
                  {p}
                </span>
              ))
            )}
          </div>
        )}
      </div>

      <div className="space-y-3">
        {ROLE_ORDER.map((role) => {
          const a = agents.find((x) => x.role === role)!;
          const models =
            (a.provider && defaults?.suggested_models[a.provider]) ??
            defaults?.suggested_models.cursor ??
            [];
          return (
            <div key={role} className="grid grid-cols-12 gap-2 items-center">
              <div className="col-span-2 text-sm text-slate-300">
                {ROLE_LABEL[role]}
              </div>

              {isCursorBackend ? (
                <>
                  <select
                    className="col-span-7 bg-black/30 border border-panelBorder rounded-lg px-2 py-1.5 text-sm"
                    value={
                      models.length === 0 || models.includes(a.model)
                        ? a.model
                        : "__custom__"
                    }
                    onChange={(e) => {
                      if (e.target.value === "__custom__") return;
                      update(role, { model: e.target.value });
                    }}
                  >
                    {models.length === 0 && (
                      <option value={a.model}>{a.model}</option>
                    )}
                    {models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    {!models.includes(a.model) && models.length > 0 && (
                      <option value="__custom__">
                        custom: {a.model}
                      </option>
                    )}
                  </select>
                  <select
                    className="col-span-3 bg-black/30 border border-panelBorder rounded-lg px-2 py-1.5 text-sm"
                    value={a.thinking ?? ""}
                    onChange={(e) =>
                      update(role, {
                        thinking: (e.target.value || undefined) as AgentConfig["thinking"],
                      })
                    }
                    title="Reasoning effort (only honored by some models)"
                  >
                    <option value="">thinking: default</option>
                    <option value="low">thinking: low</option>
                    <option value="medium">thinking: medium</option>
                    <option value="high">thinking: high</option>
                  </select>
                </>
              ) : (
                <>
                  <select
                    className="col-span-3 bg-black/30 border border-panelBorder rounded-lg px-2 py-1.5 text-sm"
                    value={a.provider ?? "openai"}
                    onChange={(e) => {
                      const newProvider = e.target.value as Provider;
                      const list =
                        defaults?.suggested_models[newProvider] ?? [];
                      update(role, {
                        provider: newProvider,
                        model: list[0] ?? a.model,
                      });
                    }}
                  >
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="gemini">Gemini</option>
                  </select>
                  <input
                    className="col-span-5 bg-black/30 border border-panelBorder rounded-lg px-2 py-1.5 text-sm"
                    list={`models-${role}`}
                    value={a.model}
                    onChange={(e) => update(role, { model: e.target.value })}
                    placeholder="model id"
                  />
                  <div className="col-span-2 flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={2}
                      step={0.1}
                      className="w-full bg-black/30 border border-panelBorder rounded-lg px-2 py-1.5 text-sm"
                      value={a.temperature ?? 0.7}
                      onChange={(e) =>
                        update(role, { temperature: Number(e.target.value) })
                      }
                    />
                    <span className="text-[11px] text-slate-500">t°</span>
                  </div>
                </>
              )}

              <datalist id={`models-${role}`}>
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
          );
        })}
      </div>

      {health && isCursorBackend && !health.providers.cursor && (
        <div className="mt-3 text-xs text-amber-300 bg-amber-950/30 border border-amber-900 rounded-lg p-2">
          <strong>CURSOR_API_KEY missing.</strong> Get one at{" "}
          <a
            className="underline"
            href="https://cursor.com/dashboard"
            target="_blank"
            rel="noreferrer"
          >
            cursor.com/dashboard
          </a>{" "}
          and add it to <code>.env</code>, then restart the backend.
        </div>
      )}
      {health &&
        !isCursorBackend &&
        !Object.values(health.providers).some(Boolean) && (
          <div className="mt-3 text-xs text-amber-300 bg-amber-950/30 border border-amber-900 rounded-lg p-2">
            No provider API keys detected. Add at least one to{" "}
            <code>.env</code> and restart the backend.
          </div>
        )}
    </div>
  );
}
