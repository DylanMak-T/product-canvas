#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"
export NEXT_TELEMETRY_DISABLED=1
umask 077

if [ ! -x backend/.venv/bin/python ] || [ ! -f backend/.venv/.installed ] || [ backend/requirements.txt -nt backend/.venv/.installed ]; then
  command -v uv >/dev/null || { echo "请先安装 uv，再运行 Start.command。"; exit 1; }
  (
    cd backend
    if [ ! -x .venv/bin/python ]; then uv venv --python 3.12; fi
    uv pip install --python .venv/bin/python -r requirements.txt
    touch .venv/.installed
  )
fi
if [ ! -f frontend/dist/index.html ] || [ -n "$(find frontend/app frontend/public frontend/package*.json frontend/*.mjs frontend/tsconfig.json -newer frontend/dist/index.html -print -quit)" ]; then
  if ! command -v npm >/dev/null && [ -s "$HOME/.nvm/nvm.sh" ]; then
    set +u
    . "$HOME/.nvm/nvm.sh"
    set -u
  fi
  command -v npm >/dev/null || { echo "请先安装 Node.js 24 和 npm，再运行 Start.command。"; exit 1; }
  (cd frontend && npm ci --no-audit --no-fund && npm run build)
fi
exec backend/.venv/bin/python scripts/launch.py
