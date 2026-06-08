import ReactMarkdown from "react-markdown";
import type { Stage } from "../lib/types";
import { ROLE_META } from "./AgentPanel";

export function Transcript({ stages }: { stages: Stage[] }) {
  if (stages.length === 0) return null;
  return (
    <details className="panel p-4 mt-4 open:pb-5">
      <summary className="cursor-pointer text-sm text-slate-300 select-none">
        Full transcript ({stages.length} turn{stages.length === 1 ? "" : "s"})
      </summary>
      <div className="mt-4 space-y-4 max-h-[60vh] overflow-auto scrollbar-thin pr-2">
        {stages.map((s) => {
          const meta = ROLE_META[s.role];
          return (
            <div key={s.stage_id} className="border-l-2 border-panelBorder pl-3">
              <div className="flex items-center gap-2 mb-1">
                <span className={`pill bg-white/5 ${meta.color}`}>{meta.name}</span>
                <span className="text-[11px] text-slate-400">{s.label}</span>
                {s.model && (
                  <span className="text-[11px] text-slate-500">· {s.model}</span>
                )}
              </div>
              <div className="prose-agent">
                <ReactMarkdown>{s.content || " "}</ReactMarkdown>
              </div>
            </div>
          );
        })}
      </div>
    </details>
  );
}
