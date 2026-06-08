import { useCallback, useRef, useState } from "react";
import type { AgentConfig, RunRequest, Stage } from "../lib/types";

type Status = "idle" | "running" | "awaiting_user" | "refining" | "done" | "error";

export interface FinalVersion {
  content: string;
  /** Brief note about what produced this version. */
  source: string;
  createdAt: number;
}

interface UseAgentStream {
  status: Status;
  sessionId: string | null;
  stages: Stage[];
  finalContent: string | null;
  finalVersions: FinalVersion[];
  awaitingAfter: string | null;
  errorMessage: string | null;
  start: (req: RunRequest) => Promise<void>;
  refine: (userRequest: string, finalizerCfg: AgentConfig) => Promise<void>;
  selectFinalVersion: (content: string) => void;
  continueRun: (userNote?: string, userEdit?: string) => Promise<void>;
  cancel: () => Promise<void>;
  reset: () => void;
}

export function useAgentStream(): UseAgentStream {
  const [status, setStatus] = useState<Status>("idle");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [finalContent, setFinalContent] = useState<string | null>(null);
  const [finalVersions, setFinalVersions] = useState<FinalVersion[]>([]);
  const [awaitingAfter, setAwaitingAfter] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    sessionIdRef.current = null;
    setStatus("idle");
    setSessionId(null);
    setStages([]);
    setFinalContent(null);
    setFinalVersions([]);
    setAwaitingAfter(null);
    setErrorMessage(null);
  }, []);

  /** Common SSE event handlers — `onFinal` lets each caller decide what to do
   *  when the final event arrives. */
  const makeBaseHandler = (
    onFinal: (content: string) => void,
    runningStatus: Status,
    doneStatus: Status
  ) => (eventName: string, data: any) => {
    switch (eventName) {
      case "session":
        sessionIdRef.current = data.session_id;
        setSessionId(data.session_id);
        break;
      case "stage_start":
        setStages((prev) => [
          ...prev,
          {
            stage_id: data.stage_id,
            role: data.role,
            label: data.label,
            provider: data.provider,
            model: data.model,
            content: "",
            streaming: true,
            done: false,
            startedAt: Date.now(),
          },
        ]);
        setAwaitingAfter(null);
        setStatus(runningStatus);
        break;
      case "token":
        setStages((prev) =>
          prev.map((s) =>
            s.stage_id === data.stage_id
              ? { ...s, content: s.content + data.delta }
              : s
          )
        );
        break;
      case "stage_end":
        setStages((prev) =>
          prev.map((s) =>
            s.stage_id === data.stage_id
              ? { ...s, content: data.content, streaming: false, done: true }
              : s
          )
        );
        break;
      case "awaiting_user":
        setAwaitingAfter(data.after);
        setStatus("awaiting_user");
        break;
      case "final":
        onFinal(data.content);
        break;
      case "error":
        setStages((prev) =>
          prev.map((s) =>
            s.stage_id === data.stage_id
              ? { ...s, error: data.message, streaming: false, done: true }
              : s
          )
        );
        setErrorMessage(data.message);
        setStatus("error");
        break;
      case "done":
        setStatus(doneStatus);
        break;
    }
  };

  const consume = async (
    url: string,
    body: unknown,
    handleEvent: (event: string, data: any) => void
  ) => {
    const controller = new AbortController();
    abortRef.current = controller;
    let resp: Response;
    try {
      resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      setErrorMessage(`Failed to reach backend: ${(e as Error).message}`);
      setStatus("error");
      return;
    }
    if (!resp.ok || !resp.body) {
      const text = await resp.text().catch(() => "");
      setErrorMessage(`Backend error (${resp.status}): ${text || resp.statusText}`);
      setStatus("error");
      return;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const raw = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const lines = raw.split("\n");
          let evName = "message";
          let dataPayload = "";
          for (const line of lines) {
            if (line.startsWith("event:")) evName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataPayload += line.slice(5).trim();
          }
          if (!dataPayload) continue;
          try {
            handleEvent(evName, JSON.parse(dataPayload));
          } catch {
            // ignore malformed
          }
        }
      }
    } catch (e) {
      if ((e as any)?.name !== "AbortError") {
        setErrorMessage((e as Error).message);
        setStatus("error");
      }
    }
  };

  const start = useCallback(async (req: RunRequest) => {
    reset();
    setStatus("running");

    const handler = makeBaseHandler(
      (content) => {
        setFinalContent(content);
        setFinalVersions([
          { content, source: "initial run", createdAt: Date.now() },
        ]);
      },
      "running",
      "done"
    );
    await consume("/api/run", req, handler);
  }, [reset]);

  const refine = useCallback(
    async (userRequest: string, finalizerCfg: AgentConfig) => {
      if (!finalContent) return;
      abortRef.current?.abort();
      setStatus("refining");
      setErrorMessage(null);

      const handler = makeBaseHandler(
        (content) => {
          setFinalContent(content);
          setFinalVersions((prev) => [
            ...prev,
            {
              content,
              source: `refine · ${userRequest.slice(0, 80)}`,
              createdAt: Date.now(),
            },
          ]);
        },
        "refining",
        "done"
      );

      await consume(
        "/api/refine",
        {
          current_idea: finalContent,
          user_request: userRequest,
          model: finalizerCfg.model,
          thinking: finalizerCfg.thinking,
        },
        handler
      );
    },
    [finalContent]
  );

  const selectFinalVersion = useCallback((content: string) => {
    setFinalContent(content);
  }, []);

  const continueRun = useCallback(
    async (userNote?: string, userEdit?: string) => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      await fetch("/api/continue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sid,
          user_note: userNote ?? null,
          user_edit: userEdit ?? null,
        }),
      });
    },
    []
  );

  const cancel = useCallback(async () => {
    abortRef.current?.abort();
    const sid = sessionIdRef.current;
    if (sid) {
      try {
        await fetch(`/api/cancel?session_id=${sid}`, { method: "POST" });
      } catch {
        // ignore
      }
    }
    setStatus("idle");
  }, []);

  return {
    status,
    sessionId,
    stages,
    finalContent,
    finalVersions,
    awaitingAfter,
    errorMessage,
    start,
    refine,
    selectFinalVersion,
    continueRun,
    cancel,
    reset,
  };
}
