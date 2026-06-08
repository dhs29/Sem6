import { useEffect, useState } from "react";
import { AgentGrid } from "./components/AgentGrid";
import { AwaitingUserBar } from "./components/AwaitingUserBar";
import { FinalCard } from "./components/FinalCard";
import { IdeaInput } from "./components/IdeaInput";
import { Settings } from "./components/Settings";
import { Transcript } from "./components/Transcript";
import { useAgentStream } from "./hooks/useAgentStream";
import type { AgentConfig, FlowMode } from "./lib/types";

// These are placeholders; the real defaults arrive from /api/defaults on mount.
// Shape supports both the TS (Cursor) backend and the Python (multi-provider) backend.
const DEFAULT_AGENTS: AgentConfig[] = [
  { role: "writer",    model: "composer-2.5" },
  { role: "iterator",  model: "composer-2.5" },
  { role: "critic",    model: "composer-2.5", thinking: "high" },
  { role: "finalizer", model: "composer-2.5" },
];

export default function App() {
  const [agents, setAgents] = useState<AgentConfig[]>(DEFAULT_AGENTS);
  const [showSettings, setShowSettings] = useState(false);
  const stream = useAgentStream();

  // Pull live defaults from backend so suggested model lists are accurate.
  useEffect(() => {
    fetch("/api/defaults")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.agents) && d.agents.length === 4) {
          setAgents(d.agents);
        }
      })
      .catch(() => {});
  }, []);

  const handleRun = ({
    seedIdea,
    mode,
    iterationRounds,
    maxCriticLoops,
  }: {
    seedIdea: string;
    mode: FlowMode;
    iterationRounds: number;
    maxCriticLoops: number;
  }) => {
    stream.start({
      seed_idea: seedIdea,
      mode,
      iteration_rounds: iterationRounds,
      max_critic_loops: maxCriticLoops,
      agents,
    });
  };

  const running = stream.status === "running";

  return (
    <div className="min-h-screen flex flex-col">
      <header className="px-6 py-4 border-b border-panelBorder flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-emerald-400 grid place-items-center font-bold text-ink">
            A4
          </div>
          <div>
            <div className="font-semibold">Agentic Idea Refiner</div>
            <div className="text-xs text-slate-400">
              Writer → Iterator → Critic → Finalizer
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="btn-ghost text-sm"
            onClick={() => setShowSettings((s) => !s)}
          >
            {showSettings ? "Hide settings" : "Settings"}
          </button>
          {stream.status !== "idle" && (
            <button className="btn-ghost text-sm" onClick={stream.reset}>
              New idea
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-6 py-6 space-y-4">
        {showSettings && <Settings agents={agents} onChange={setAgents} />}

        <IdeaInput
          disabled={false}
          running={running || stream.status === "awaiting_user"}
          onRun={handleRun}
          onCancel={stream.cancel}
        />

        {stream.status === "awaiting_user" && stream.awaitingAfter && (
          <AwaitingUserBar
            after={stream.awaitingAfter}
            onContinue={(note, edit) => stream.continueRun(note, edit)}
          />
        )}

        {stream.errorMessage && (
          <div className="panel p-3 border border-red-500/40 text-sm text-red-300">
            {stream.errorMessage}
          </div>
        )}

        {stream.stages.length > 0 && <AgentGrid stages={stream.stages} />}

        {stream.finalContent && (
          <FinalCard
            content={stream.finalContent}
            versions={stream.finalVersions}
            finalizerCfg={
              agents.find((a) => a.role === "finalizer") ?? agents[3]
            }
            refining={stream.status === "refining"}
            onRefine={(req) =>
              stream.refine(
                req,
                agents.find((a) => a.role === "finalizer") ?? agents[3]
              )
            }
            onSelectVersion={stream.selectFinalVersion}
          />
        )}

        <Transcript stages={stream.stages} />
      </main>

      <footer className="px-6 py-3 text-[11px] text-slate-500 border-t border-panelBorder">
        Local-only · Your idea and the agents' messages never leave your machine except
        to the LLM providers you've configured.
      </footer>
    </div>
  );
}
