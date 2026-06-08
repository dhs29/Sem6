import { useState } from "react";
import type { FlowMode } from "../lib/types";

interface Props {
  disabled: boolean;
  onRun: (params: {
    seedIdea: string;
    mode: FlowMode;
    iterationRounds: number;
    maxCriticLoops: number;
  }) => void;
  onCancel?: () => void;
  running: boolean;
}

export function IdeaInput({ disabled, onRun, onCancel, running }: Props) {
  const [seedIdea, setSeedIdea] = useState("");
  const [mode, setMode] = useState<FlowMode>("sequential");
  const [iterationRounds, setIterationRounds] = useState(2);
  const [maxCriticLoops, setMaxCriticLoops] = useState(1);

  const submit = () => {
    if (!seedIdea.trim()) return;
    onRun({ seedIdea: seedIdea.trim(), mode, iterationRounds, maxCriticLoops });
  };

  return (
    <div className="panel p-4">
      <label className="block text-sm font-medium text-slate-200 mb-2">
        Your idea (seed)
      </label>
      <textarea
        className="w-full bg-black/30 border border-panelBorder rounded-xl p-3 text-sm min-h-[110px] resize-y focus:outline-none focus:ring-2 focus:ring-violet-500/40"
        placeholder="Drop your raw idea here — one line or a paragraph. The Writer will give it shape."
        value={seedIdea}
        onChange={(e) => setSeedIdea(e.target.value)}
        disabled={disabled || running}
      />

      <div className="mt-3 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1 uppercase tracking-wider">
            Flow mode
          </label>
          <select
            className="w-full bg-black/30 border border-panelBorder rounded-lg px-2 py-2 text-sm"
            value={mode}
            onChange={(e) => setMode(e.target.value as FlowMode)}
            disabled={running}
          >
            <option value="sequential">Sequential (one pass)</option>
            <option value="loops">Loops (critic re-reviews)</option>
            <option value="user_in_loop">User-in-loop (I approve each stage)</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1 uppercase tracking-wider">
            Iteration rounds
          </label>
          <input
            type="number"
            min={1}
            max={6}
            className="w-full bg-black/30 border border-panelBorder rounded-lg px-2 py-2 text-sm"
            value={iterationRounds}
            onChange={(e) => setIterationRounds(Number(e.target.value))}
            disabled={running}
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1 uppercase tracking-wider">
            Critic loops
          </label>
          <input
            type="number"
            min={0}
            max={4}
            className="w-full bg-black/30 border border-panelBorder rounded-lg px-2 py-2 text-sm disabled:opacity-40"
            value={maxCriticLoops}
            onChange={(e) => setMaxCriticLoops(Number(e.target.value))}
            disabled={running || mode !== "loops"}
          />
        </div>
        <div className="flex gap-2">
          {!running ? (
            <button
              className="btn-primary w-full"
              onClick={submit}
              disabled={disabled || !seedIdea.trim()}
            >
              Run the agents
            </button>
          ) : (
            <button className="btn-ghost w-full" onClick={onCancel}>
              Stop
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
