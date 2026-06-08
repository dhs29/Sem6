import { Hono } from "hono";
import { streamSSE } from "hono/streaming";

import { settings } from "./config.js";
import { listModels } from "./cursor-runner.js";
import {
  cancelSession,
  continueSession,
  makeRefineSession,
  makeSession,
  runFlow,
  runRefineFlow,
} from "./orchestrator.js";
import {
  ContinueRequest,
  DEFAULT_AGENTS,
  RefineRequest,
  RunRequest,
} from "./types.js";

export const api = new Hono();

api.get("/health", async (c) => {
  return c.json({
    status: "ok",
    providers: {
      cursor: Boolean(settings.cursorApiKey),
      // kept for frontend compatibility with the Python backend's shape
      openai: false,
      anthropic: false,
      gemini: false,
    },
  });
});

api.get("/defaults", async (c) => {
  const live = await listModels();
  const built_in = [
    "composer-2.5",
    "auto",
    "claude-4.6-sonnet",
    "claude-opus-4-7",
    "gpt-5.5",
    "gpt-5.5-medium",
    "gemini-3.1-pro",
  ];
  const ids = live && live.length > 0 ? live : built_in;
  // Frontend's Settings expects a `suggested_models` map keyed by provider;
  // we expose all Cursor models under one "cursor" key, then keep the legacy
  // shape too so the existing UI doesn't break if user switches backends.
  return c.json({
    agents: DEFAULT_AGENTS,
    providers: ["cursor"],
    suggested_models: {
      cursor: ids,
      openai: ids,
      anthropic: ids,
      gemini: ids,
    },
  });
});

api.post("/run", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = RunRequest.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "invalid request", details: parsed.error.flatten() }, 400);
  }
  const req = parsed.data;
  const sess = makeSession(req);

  return streamSSE(c, async (stream) => {
    // Allow client disconnect to cancel the session.
    stream.onAbort(() => {
      cancelSession(sess.id);
    });

    try {
      for await (const ev of runFlow(sess)) {
        await stream.writeSSE({
          event: ev.type,
          data: JSON.stringify(ev.data),
        });
      }
    } catch (err) {
      await stream.writeSSE({
        event: "error",
        data: JSON.stringify({
          message: err instanceof Error ? err.message : String(err),
        }),
      });
    }
  });
});

api.post("/refine", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = RefineRequest.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "invalid request", details: parsed.error.flatten() },
      400
    );
  }
  const req = parsed.data;
  const sess = makeRefineSession(req);

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => cancelSession(sess.id));
    try {
      for await (const ev of runRefineFlow(sess, req)) {
        await stream.writeSSE({ event: ev.type, data: JSON.stringify(ev.data) });
      }
    } catch (err) {
      await stream.writeSSE({
        event: "error",
        data: JSON.stringify({
          message: err instanceof Error ? err.message : String(err),
        }),
      });
    }
  });
});

api.post("/continue", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = ContinueRequest.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "invalid request" }, 400);
  }
  const ok = continueSession(
    parsed.data.session_id,
    parsed.data.user_note ?? null,
    parsed.data.user_edit ?? null
  );
  if (!ok) return c.json({ error: "session not found or not paused" }, 404);
  return c.json({ ok: true });
});

api.post("/cancel", async (c) => {
  const sessionId = c.req.query("session_id");
  if (!sessionId) return c.json({ error: "session_id required" }, 400);
  cancelSession(sessionId);
  return c.json({ ok: true });
});
