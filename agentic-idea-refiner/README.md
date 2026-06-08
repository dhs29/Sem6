# Agentic Idea Refiner

A 4-agent system that helps you take a raw idea and turn it into a polished, pressure-tested
final proposal. You watch the agents' tokens stream into the UI in real time.

```
your seed idea
      ↓
  ┌──────────┐    ┌────────────┐    ┌──────────┐    ┌──────────────┐
  │  Writer  │ ⇄  │  Iterator  │ →  │  Critic  │ →  │  Finalizer   │
  └──────────┘    └────────────┘    └──────────┘    └──────────────┘
       \___________ refining dialogue ___________/        ↓
                                                    final idea doc
```

## What each agent does

| Agent     | Role                                                                                         |
| --------- | -------------------------------------------------------------------------------------------- |
| Writer    | Turns your raw seed into a structured first draft (problem, users, mechanism, value).        |
| Iterator  | Has a 2–3 round back-and-forth with the Writer to sharpen and improve the draft.             |
| Critic    | Devil's advocate — finds hidden assumptions, weakest claims, failure modes, and risks.       |
| Finalizer | Reads the whole history, addresses critique, produces the clean final idea.                  |

Every agent's model is configurable in the UI (open Settings).

## Flow modes

- **Sequential** — one straight pass through all four agents.
- **Loops** — after the Critic, the Writer addresses the critique and the Critic re-reviews; repeat up to N times before the Finalizer.
- **User-in-loop** — pauses after every agent so you can approve, leave a note, or edit the output before continuing.

## Two backends — pick one

| Backend | Authentication | Best for |
| --- | --- | --- |
| **`backend-ts/`** (default) | One `CURSOR_API_KEY`, uses your Cursor subscription | You already pay for Cursor and don't want more API keys |
| **`backend/`** (Python) | `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GOOGLE_API_KEY` | You want each agent on a literally-different vendor's model |

Both expose the same SSE event protocol — the frontend works with either.

## Setup — TypeScript backend (recommended)

### 1. Prereqs

- **Node 18+** with **npm** (check: `node --version && npm --version`)
- A **Cursor account** with a usable plan

On macOS, if `npm` isn't installed:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install node
```

### 2. Get a Cursor API key

1. Open <https://cursor.com/dashboard>
2. Settings → Integrations / API keys → **Create new API key**
3. Copy the key (`cursor_...`)

### 3. Configure

```bash
cp .env.example .env
# then edit .env and paste your CURSOR_API_KEY
```

### 4. Run (one script)

```bash
./run.sh
```

That:

1. Installs the TS backend deps via npm
2. Starts the backend on <http://127.0.0.1:8000>
3. Installs the React frontend deps
4. Starts the frontend on <http://localhost:5173>

Open the frontend URL when the terminal says "Local:".

### Run pieces manually

```bash
# terminal 1
cd backend-ts && npm install && npm run start

# terminal 2
cd frontend && npm install && npm run dev
```

## Setup — Python backend (alternative)

Use this if you'd rather pay each provider directly. You need at least one of:
OpenAI, Anthropic, or Google Gemini API keys.

```bash
cp .env.example .env
# add OPENAI_API_KEY / ANTHROPIC_API_KEY / GOOGLE_API_KEY
BACKEND=python ./run.sh
```

Or manually:

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m app.main
```

Python 3.10+ required. On macOS: `brew install python@3.12`.

## How to use

1. Paste a one-line or one-paragraph idea into the **Your idea** box.
2. Pick a flow mode (start with **Sequential**).
3. (Optional) Open **Settings** to assign different models per agent.
4. Click **Run the agents**. Watch the 4 panels stream as each agent takes its turn.
5. The **Final Idea** card appears at the bottom — copy or download as Markdown.

## Picking Cursor models

On startup the TS backend calls `Cursor.models.list()` against your account and
exposes the result in Settings. The model id is whatever the SDK returns
(e.g. `composer-2.5`, `auto`, vendor-prefixed claude/gpt/gemini variants).

You can also set the **thinking** dropdown per agent (`low` / `medium` / `high`)
— the SDK applies it as a model parameter for models that support reasoning
effort (Critic defaults to `high` so it pushes harder on weaknesses).

If `Cursor.models.list()` fails for any reason, the UI falls back to a curated
suggestion list. You can always type a model id by hand.

## Project layout

```
agentic-idea-refiner/
├── .env.example
├── README.md
├── run.sh                    one-shot bootstrap (BACKEND=ts|python)
├── backend-ts/               (default) TypeScript backend, uses @cursor/sdk
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts          Hono server entrypoint
│       ├── routes.ts         /api/run (SSE), /continue, /cancel, /health, /defaults
│       ├── config.ts         env loading
│       ├── types.ts          schemas + SSE event protocol
│       ├── prompts.ts        role-specific system prompts
│       ├── cursor-runner.ts  per-stage Cursor SDK wrapper (plan mode, ephemeral cwd)
│       └── orchestrator.ts   flow modes + session store
├── backend/                  (alternative) Python backend, direct providers
│   ├── requirements.txt
│   └── app/
│       ├── main.py
│       ├── routes.py
│       ├── config.py, models.py
│       ├── orchestrator.py
│       ├── providers/        OpenAI / Anthropic / Gemini
│       └── agents/prompts.py
└── frontend/                 React + Vite + Tailwind (works with either backend)
    ├── vite.config.ts        proxies /api/* to localhost:8000
    └── src/...
```

## How the TS backend uses the Cursor SDK

Each agent stage is a short-lived Cursor agent:

1. `Agent.create({ model, mode: "plan", local: { cwd: tempdir, settingSources: [] } })`
   — plan mode + an ephemeral empty cwd guarantees the agent can't touch your files.
2. `agent.send(prompt, { onDelta: ... })` — streams text deltas, which we forward over SSE.
3. `await run.wait()` — confirms the run terminated cleanly.
4. `await agent[Symbol.asyncDispose]()` — releases resources; the tempdir is removed too.

The full transcript (system prompt + prior agents' outputs) is rebuilt and passed in each prompt,
so each call is essentially stateless from the SDK's perspective. The orchestrator owns the conversation
state.

## Extending it

- **Add another agent role**: add to `AgentRole` enum, write a prompt in
  `prompts.ts`, add a stage to `runFlow`, update the frontend grid + a color in
  `tailwind.config.js`.
- **Add a different runtime**: swap `cursor-runner.ts` for another implementation
  that exposes `runStage(opts)`. Everything above it is portable.
- **Persist sessions**: the in-memory `SESSIONS` map is fine for local. For
  multi-process or restart-safe runs, swap it for Redis or SQLite.

## Troubleshooting

- **"CURSOR_API_KEY is not set"** → put your key in `.env` and restart the backend.
- **Agent produces no text** → some Cursor models prefer the assistant-message path
  over token deltas; the wrapper falls back to `run.conversation()` automatically.
  If you still see blanks, try a different model id in Settings.
- **`Cursor.models.list()` returns nothing** → either the key is unauthorized or
  the network can't reach Cursor. Try the curated list in the UI; the dropdown
  also accepts free-form input.
- **CORS errors when calling backend directly** → the Vite dev server proxies
  `/api/*` for you. If you call from another origin, add it to `FRONTEND_ORIGIN`
  in `.env`.

## License

MIT — do whatever you want with it.
