#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js (>= 20) is required to run Dockstation setup."
  echo "Install it from https://nodejs.org/ (macOS: brew install node)"
  exit 1
fi

exec node "$(dirname "$0")/setup.mjs" "$@"
