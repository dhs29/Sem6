import ReactMarkdown from "react-markdown";
import type { AgentRole, Stage } from "../lib/types";

const ROLE_META: Record<AgentRole, { name: string; color: string; ring: string; desc: string; emoji: string }> = {
  writer:    { name: "Writer",    color: "text-writer",    ring: "ring-writer/30",    desc: "Drafts the idea",            emoji: "✍️" },
  iterator:  { name: "Iterator",  color: "text-iterator",  ring: "ring-iterator/30",  desc: "Refines via dialogue",       emoji: "🔁" },
  critic:    { name: "Critic",    color: "text-critic",    ring: "ring-critic/30",    desc: "Pokes holes",                emoji: "🧨" },
  finalizer: { name: "Finalizer", color: "text-finalizer", ring: "ring-finalizer/30", desc: "Synthesizes the final idea", emoji: "✅" },
};

interface Props {
  role: AgentRole;
  stages: Stage[];           // all stages performed by this role
  activeStageId: string | null; // currently streaming stage (if any)
}

export function AgentPanel({ role, stages, activeStageId }: Props) {
  const meta = ROLE_META[role];
  const latest = stages[stages.length - 1];
  const isActive = !!latest && latest.stage_id === activeStageId && latest.streaming;

  return (
    <div className={`panel p-4 flex flex-col min-h-[280px] ring-1 ${isActive ? meta.ring : "ring-transparent"} transition-all`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xl leading-none">{meta.emoji}</span>
          <div>
            <div className={`font-semibold ${meta.color}`}>{meta.name}</div>
            <div className="text-[11px] text-slate-400">{meta.desc}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {latest?.model && (
            <span className="pill bg-white/5 text-slate-300">{latest.model}</span>
          )}
          {isActive && (
            <span className={`pill bg-white/5 ${meta.color}`}>
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </span>
          )}
        </div>
      </div>

      <div className="text-[11px] text-slate-500 mb-2">
        {stages.length === 0
          ? "Waiting…"
          : `${stages.length} turn${stages.length === 1 ? "" : "s"} · latest: ${latest!.label}`}
      </div>

      <div className="flex-1 overflow-auto scrollbar-thin pr-1">
        {stages.length === 0 ? (
          <div className="text-slate-500 text-sm italic mt-6">
            This agent hasn't spoken yet.
          </div>
        ) : (
          <div className="prose-agent">
            <ReactMarkdown>{latest!.content || " "}</ReactMarkdown>
          </div>
        )}
        {latest?.error && (
          <div className="mt-3 text-xs text-red-400 bg-red-950/40 border border-red-900 rounded-lg p-2">
            {latest.error}
          </div>
        )}
      </div>
    </div>
  );
}

export { ROLE_META };
