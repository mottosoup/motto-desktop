#!/usr/bin/env bash
set -euo pipefail

version="${1:?version required}"
asset="${2:?asset path required}"
output="${3:?output directory required}"
notes="${4:-Motto release ${version}}"
platform="${5:-linux-x86_64}"
repo="mottosoup/motto-desktop"
tag="v${version}"

mkdir -p "$output"
name="$(basename "$asset")"
sha256="$(sha256sum "$asset" | awk '{print $1}')"
size="$(stat -c '%s' "$asset")"
url="https://github.com/${repo}/releases/download/${tag}/${name}"

jq -n \
  --arg version "$version" \
  --arg notes "$notes" \
  --arg platform "$platform" \
  --arg url "$url" \
  --arg sha256 "$sha256" \
  --argjson size "$size" \
  '{
    schema: 1,
    channel: "stable",
    version: $version,
    min_supported: "0.1.0",
    notes: $notes,
    platforms: {
      ($platform): { url: $url, sha256: $sha256, size: $size }
    }
  }' > "$output/update.json"

if [[ -z "${RELEASE_SIGNING_KEY:-}" ]]; then
  echo "RELEASE_SIGNING_KEY is required" >&2
  exit 1
fi
key_file="$(mktemp)"
trap 'rm -f "$key_file"' EXIT
printf '%s\n' "$RELEASE_SIGNING_KEY" > "$key_file"
chmod 600 "$key_file"
openssl pkeyutl -sign -rawin -inkey "$key_file" -in "$output/update.json" -out "$output/update.sig.raw"
base64 -w0 "$output/update.sig.raw" > "$output/update.sig"
rm "$output/update.sig.raw"
