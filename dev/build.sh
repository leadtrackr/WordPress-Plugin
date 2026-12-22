#!/usr/bin/env bash
# Builds the settings page (app/ -> app/dist). "dev/build.sh --watch" rebuilds on every change.
set -euo pipefail
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR/app"

if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  npm ci
fi

if [ "${1:-}" = "--watch" ]; then
  exec npx vite build --watch
fi
npm run build
