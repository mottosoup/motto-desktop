#!/usr/bin/env bash
set -euo pipefail

version="${1:?version required}"
output="${2:?output directory required}"
notes="${3:-Motto release ${version}}"
shift 3
if [[ $# -eq 0 ]]; then
  echo "at least one platform=asset argument is required" >&2
  exit 1
fi
repo="mottosoup/motto-desktop"
tag="v${version}"

mkdir -p "$output"
manifest="$output/update.json"
jq -n \
  --arg version "$version" \
  --arg notes "$notes" \
  '{
    schema: 1,
    channel: "stable",
    version: $version,
    min_supported: "0.1.0",
    notes: $notes,
    platforms: {}
  }' > "$manifest"

for entry in "$@"; do
  platform="${entry%%=*}"
  asset="${entry#*=}"
  if [[ -z "$platform" || -z "$asset" || ! -f "$asset" ]]; then
    echo "invalid platform=asset entry: $entry" >&2
    exit 1
  fi
  name="$(basename "$asset")"
  sha256="$(sha256sum "$asset" | awk '{print $1}')"
  size="$(stat -c '%s' "$asset")"
  url="https://github.com/${repo}/releases/download/${tag}/${name}"
  jq \
    --arg platform "$platform" \
    --arg url "$url" \
    --arg sha256 "$sha256" \
    --argjson size "$size" \
    '.platforms[$platform] = {url: $url, sha256: $sha256, size: $size}' \
    "$manifest" > "$manifest.tmp"
  mv "$manifest.tmp" "$manifest"
done

if [[ -z "${RELEASE_SIGNING_KEY:-}" ]]; then
  echo "RELEASE_SIGNING_KEY is required" >&2
  exit 1
fi
key_file="$(mktemp)"
trap 'rm -f "$key_file"' EXIT
printf '%s\n' "$RELEASE_SIGNING_KEY" > "$key_file"
chmod 600 "$key_file"
openssl pkeyutl -sign -rawin -inkey "$key_file" -in "$manifest" -out "$output/update.sig.raw"
base64 -w0 "$output/update.sig.raw" > "$output/update.sig"
rm "$output/update.sig.raw"
