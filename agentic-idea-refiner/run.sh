#!/usr/bin/env bash
# Convenience: bootstrap and run both backend and frontend dev servers.
#
# Defaults to the TypeScript backend (uses your Cursor subscription).
# Set BACKEND=python to use the alternative Python backend (direct provider keys).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"

BACKEND="${BACKEND:-ts}"

if [ ! -f .env ]; then
  echo ">> Copying .env.example to .env (edit it to add your API key)"
  cp .env.example .env
fi

start_backend_ts() {
  cd "$HERE/backend-ts"
  if [ ! -d node_modules ]; then
    echo ">> Installing TS backend deps..."
    npm install
  fi
  echo ">> Starting TS backend on http://127.0.0.1:8000 ..."
  npm run start &
  BACKEND_PID=$!
}

start_backend_python() {
  cd "$HERE/backend"
  if [ ! -d .venv ]; then
    echo ">> Creating Python venv..."
    python3 -m venv .venv
  fi
  # shellcheck source=/dev/null
  source .venv/bin/activate
  echo ">> Installing Python backend deps..."
  pip install --quiet --upgrade pip
  pip install --quiet -r requirements.txt
  echo ">> Starting Python backend on http://127.0.0.1:8000 ..."
  python -m app.main &
  BACKEND_PID=$!
}

if [ "$BACKEND" = "python" ]; then
  start_backend_python
else
  start_backend_ts
fi

trap 'echo ">> Stopping backend"; kill $BACKEND_PID 2>/dev/null || true' EXIT

cd "$HERE/frontend"
if [ ! -d node_modules ]; then
  echo ">> Installing frontend deps..."
  npm install
fi

echo ">> Starting frontend on http://localhost:5173 ..."
npm run dev
