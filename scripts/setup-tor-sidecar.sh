#!/usr/bin/env bash
set -euo pipefail

version="${TOR_VERSION:-16.0.4}"
target="${MOTTO_TOR_TARGET:-${1:-}}"
if [[ -z "$target" ]]; then
  target="$(rustc -vV | awk '/host:/ {print $2}')"
fi
case "$target" in
  x86_64-unknown-linux-gnu) bundle="linux-x86_64" ;;
  aarch64-unknown-linux-gnu) bundle="linux-aarch64" ;;
  x86_64-pc-windows-msvc|x86_64-pc-windows-gnu) bundle="windows-x86_64" ;;
  x86_64-apple-darwin) bundle="macos-x86_64" ;;
  aarch64-apple-darwin) bundle="macos-aarch64" ;;
  *) echo "unsupported Tor sidecar target: $target" >&2; exit 1 ;;
esac

root="$(cd "$(dirname "$0")/.." && pwd)"
destination="$root/apps/desktop/src-tauri/resources/tor"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

url="https://dist.torproject.org/torbrowser/${version}/tor-expert-bundle-${bundle}-${version}.tar.gz"
echo "Downloading $url"
curl -fL --retry 3 --max-time 300 "$url" -o "$tmp/tor.tar.gz"
tar -xzf "$tmp/tor.tar.gz" -C "$tmp"

rm -rf "$destination"
mkdir -p "$destination"
case "$bundle" in
  windows-*)
    cp "$tmp/tor/tor.exe" "$destination/tor.exe"
    shopt -s nullglob
    for library in "$tmp"/tor/*.dll; do cp "$library" "$destination/"; done
    ;;
  macos-*)
    cp "$tmp/tor/tor" "$destination/tor"
    cp "$tmp"/tor/*.dylib "$destination/"
    ;;
  *)
    cp "$tmp/tor/tor" "$destination/tor"
    cp "$tmp"/tor/lib*.so* "$destination/"
    ;;
esac
cp "$tmp/data/geoip" "$destination/geoip"
cp "$tmp/data/geoip6" "$destination/geoip6"

chmod 755 "$destination/tor" "$destination/tor.exe" 2>/dev/null || true
find "$destination" -type f ! -name 'tor' ! -name 'tor.exe' -exec chmod 644 {} +
echo "Installed $bundle Tor sidecar resources in $destination"
