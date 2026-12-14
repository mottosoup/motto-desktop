#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
target="${MOTTO_AGENT_TARGET:-${1:-$(rustc -vV | awk '/host:/ {print $2}')}}"
case "$target" in
  x86_64-unknown-linux-gnu) pkg_target="node22-linux-x64" ;;
  aarch64-unknown-linux-gnu) pkg_target="node22-linux-arm64" ;;
  x86_64-pc-windows-msvc|x86_64-pc-windows-gnu) pkg_target="node22-win-x64" ;;
  aarch64-pc-windows-msvc) pkg_target="node22-win-arm64" ;;
  x86_64-apple-darwin) pkg_target="node22-macos-x64" ;;
  aarch64-apple-darwin) pkg_target="node22-macos-arm64" ;;
  *) echo "unsupported agent target: $target" >&2; exit 1 ;;
esac
pnpm exec node build.mjs
pnpm exec pkg dist/agent.cjs --targets "$pkg_target" --output dist/motto-agent
source="dist/motto-agent"
if [[ -f "${source}.exe" ]]; then source="${source}.exe"; fi
destination="../desktop/src-tauri/binaries/motto-agent-${target}"
if [[ "$target" == *windows* ]]; then destination="${destination}.exe"; fi
mkdir -p ../desktop/src-tauri/binaries
cp "$source" "$destination"
if [[ "$target" != *windows* ]]; then chmod +x "$destination"; fi
echo "wrote $destination"
