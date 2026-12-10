#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
pnpm exec node build.mjs
pnpm exec pkg dist/agent.cjs --targets node22-linux-x64 --output dist/motto-agent
target="$(rustc -vV | awk '/host:/ {print $2}')"
mkdir -p ../desktop/src-tauri/binaries
cp dist/motto-agent "../desktop/src-tauri/binaries/motto-agent-${target}"
chmod +x "../desktop/src-tauri/binaries/motto-agent-${target}"
echo "wrote ../desktop/src-tauri/binaries/motto-agent-${target}"
