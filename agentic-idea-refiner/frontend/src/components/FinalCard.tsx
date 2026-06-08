import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { FinalVersion } from "../hooks/useAgentStream";
import type { AgentConfig } from "../lib/types";

interface Props {
  content: string;
  versions: FinalVersion[];
  finalizerCfg: AgentConfig;
  refining: boolean;
  onRefine: (request: string) => void;
  onSelectVersion: (content: string) => void;
}

export function FinalCard({
  content,
  versions,
  finalizerCfg,
  refining,
  onRefine,
  onSelectVersion,
}: Props) {
  const [refineInput, setRefineInput] = useState("");
  const [showRefine, setShowRefine] = useState(false);

  // Find which version index is currently shown (by content match).
  const currentIdx = versions.findIndex((v) => v.content === content);
  const hasVersions = versions.length > 1;

  // Reset textarea when refining finishes successfully (new version appears).
  useEffect(() => {
    if (!refining) {
      // No automatic clear so user can tweak & resubmit; reset only on success.
    }
  }, [refining]);

  const copy = () => navigator.clipboard.writeText(content);
  const download = () => {
    const blob = new Blob([content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `final-idea-v${currentIdx + 1}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitRefine = () => {
    const text = refineInput.trim();
    if (!text || refining) return;
    onRefine(text);
    setRefineInput("");
  };

  const goPrev = () => {
    if (currentIdx > 0) onSelectVersion(versions[currentIdx - 1].content);
  };
  const goNext = () => {
    if (currentIdx >= 0 && currentIdx < versions.length - 1) {
      onSelectVersion(versions[currentIdx + 1].content);
    }
  };

  return (
    <div className="panel p-5 border border-finalizer/40 ring-1 ring-finalizer/30">
      <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xl">✅</span>
          <h2 className="font-semibold text-finalizer">Final Idea</h2>
          {hasVersions && currentIdx >= 0 && (
            <span className="pill bg-white/5 text-slate-300 ml-1">
              v{currentIdx + 1} of {versions.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasVersions && (
            <div className="flex items-center gap-1">
              <button
                className="btn-ghost text-xs px-2 py-1 disabled:opacity-30"
                onClick={goPrev}
                disabled={currentIdx <= 0}
                title="Previous version"
              >
                ←
              </button>
              <button
                className="btn-ghost text-xs px-2 py-1 disabled:opacity-30"
                onClick={goNext}
                disabled={currentIdx < 0 || currentIdx >= versions.length - 1}
                title="Next version"
              >
                →
              </button>
            </div>
          )}
          <button className="btn-ghost text-xs" onClick={copy}>
            Copy
          </button>
          <button className="btn-ghost text-xs" onClick={download}>
            Download .md
          </button>
        </div>
      </div>

      {currentIdx >= 0 && versions[currentIdx]?.source && hasVersions && (
        <div className="text-[11px] text-slate-500 mb-2 italic">
          {versions[currentIdx].source}
        </div>
      )}

      <div className="prose-agent">
        <ReactMarkdown>{content}</ReactMarkdown>
      </div>

      {/* ── Refine bar ─────────────────────────────────────────────────────── */}
      <div className="mt-5 pt-4 border-t border-panelBorder">
        {!showRefine ? (
          <button
            className="btn-ghost text-sm w-full text-left"
            onClick={() => setShowRefine(true)}
          >
            <span className="text-finalizer">+ Refine this idea</span>
            <span className="text-slate-500 ml-2">
              tell the Finalizer what to change
            </span>
          </button>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-200">
                What should change?
              </label>
              <button
                className="text-xs text-slate-400 hover:text-slate-200"
                onClick={() => setShowRefine(false)}
              >
                hide
              </button>
            </div>
            <textarea
              className="w-full bg-black/30 border border-panelBorder rounded-xl p-3 text-sm min-h-[80px] focus:outline-none focus:ring-2 focus:ring-finalizer/40"
              placeholder='e.g. "Focus on enterprise users instead of consumers" or "Add a pricing section" or "The cost section is too speculative, tighten it."'
              value={refineInput}
              onChange={(e) => setRefineInput(e.target.value)}
              disabled={refining}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submitRefine();
              }}
            />
            <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[11px] text-slate-500">
                Using <span className="text-slate-300">{finalizerCfg.model}</span>
                {finalizerCfg.thinking && (
                  <> · thinking: {finalizerCfg.thinking}</>
                )}
                <span className="ml-2 opacity-60">⌘+Enter to submit</span>
              </div>
              <button
                className="btn-primary text-sm"
                disabled={!refineInput.trim() || refining}
                onClick={submitRefine}
              >
                {refining ? "Refining…" : "Update idea"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
