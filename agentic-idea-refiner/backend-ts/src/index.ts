import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { settings } from "./config.js";
import { api } from "./routes.js";

const app = new Hono();

app.use(
  "/api/*",
  cors({
    origin: [
      settings.frontendOrigin,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ],
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Accept"],
    credentials: true,
  })
);

app.route("/api", api);

app.get("/", (c) =>
  c.json({
    name: "Agentic Idea Refiner API (TypeScript / Cursor SDK)",
    docs: "see /api/health and /api/defaults",
    note: settings.cursorApiKey
      ? "CURSOR_API_KEY detected."
      : "CURSOR_API_KEY missing. Set it in .env before running.",
  })
);

serve(
  { fetch: app.fetch, port: settings.port, hostname: settings.host },
  (info) => {
    console.log(
      `Agentic Idea Refiner backend (TS) listening on http://${info.address}:${info.port}`
    );
    if (!settings.cursorApiKey) {
      console.warn(
        "⚠️  CURSOR_API_KEY is not set. Get one at https://cursor.com/dashboard and put it in .env."
      );
    }
  }
);
