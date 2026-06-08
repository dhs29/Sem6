import type { AgentRole, Stage } from "../lib/types";
import { AgentPanel } from "./AgentPanel";

const ROLES: AgentRole[] = ["writer", "iterator", "critic", "finalizer"];

export function AgentGrid({ stages }: { stages: Stage[] }) {
  const activeStageId = stages.find((s) => s.streaming)?.stage_id ?? null;
  const byRole: Record<AgentRole, Stage[]> = {
    writer: [],
    iterator: [],
    critic: [],
    finalizer: [],
  };
  for (const s of stages) byRole[s.role].push(s);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      {ROLES.map((role) => (
        <AgentPanel
          key={role}
          role={role}
          stages={byRole[role]}
          activeStageId={activeStageId}
        />
      ))}
    </div>
  );
}
