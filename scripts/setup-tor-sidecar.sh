#!/usr/bin/env bash
set -euo pipefail

version="${TOR_VERSION:-16.0.4}"
root="$(cd "$(dirname "$0")/.." && pwd)"
target="$root/apps/desktop/src-tauri/resources/tor"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

url="https://dist.torproject.org/torbrowser/${version}/tor-expert-bundle-linux-x86_64-${version}.tar.gz"
echo "Downloading $url"
curl -fL --retry 3 --max-time 300 "$url" -o "$tmp/tor.tar.gz"
tar -xzf "$tmp/tor.tar.gz" -C "$tmp"

rm -rf "$target"
mkdir -p "$target"
cp "$tmp/tor/tor" "$target/tor"
cp "$tmp"/tor/lib*.so* "$target/"
cp "$tmp/data/geoip" "$target/geoip"
cp "$tmp/data/geoip6" "$target/geoip6"
chmod 755 "$target/tor"
chmod 644 "$target"/lib*.so* "$target/geoip" "$target/geoip6"
echo "Installed Tor sidecar resources in $target"
