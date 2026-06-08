import { useState } from "react";

interface Props {
  after: string;
  onContinue: (note?: string, edit?: string) => void;
}

export function AwaitingUserBar({ after, onContinue }: Props) {
  const [note, setNote] = useState("");
  const [edit, setEdit] = useState("");
  const [showEdit, setShowEdit] = useState(false);

  return (
    <div className="panel p-4 border-violet-500/40 ring-1 ring-violet-500/30">
      <div className="flex items-start gap-3">
        <div className="text-violet-300 mt-0.5">⏸️</div>
        <div className="flex-1">
          <div className="text-sm text-slate-200 font-medium">
            Paused after: <span className="text-violet-300">{after}</span>
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            Approve to continue, or leave a note / edit the output before moving on.
          </div>

          <input
            className="mt-3 w-full bg-black/30 border border-panelBorder rounded-lg px-2 py-1.5 text-sm"
            placeholder="Optional note for the next agent (e.g. 'focus on cost, not features')"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />

          {!showEdit ? (
            <button
              className="mt-2 text-xs text-slate-400 hover:text-slate-200 underline underline-offset-2"
              onClick={() => setShowEdit(true)}
            >
              Edit the previous output…
            </button>
          ) : (
            <textarea
              className="mt-2 w-full bg-black/30 border border-panelBorder rounded-lg p-2 text-sm min-h-[90px]"
              placeholder="Paste your replacement text here. Leave blank to keep the agent's version."
              value={edit}
              onChange={(e) => setEdit(e.target.value)}
            />
          )}

          <div className="mt-3 flex gap-2">
            <button
              className="btn-primary"
              onClick={() => onContinue(note.trim() || undefined, edit.trim() || undefined)}
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
