# Signed releases

Motto updates are distributed as public GitHub Releases and verified with a pinned Ed25519 release key.

## Assets

- `update.json` — signed update manifest
- `update.sig` — base64 Ed25519 signature over the exact `update.json` bytes
- platform binary — for example `Motto_0.1.0_amd64.deb`

The current release is `v0.1.3`. Native builds are published for Linux x86_64, Windows x86_64, macOS x86_64, and macOS arm64. The app fetches the latest release and assets through Tor, using the GitHub Releases API with the public latest-release page as a fallback when the API is rate-limited. It verifies the manifest signature, version, platform, size, and SHA-256 before saving the asset. Installation is manual.

## Release key

The public key is compiled into the native client at `apps/desktop/src-tauri/release-key.pub`.

The private key is stored offline as `RELEASE_SIGNING_KEY` in GitHub Actions secrets as PEM. It must never be committed.

For a local test key:

```bash
mkdir -p ~/.motto
openssl genpkey -algorithm ED25519 -out ~/.motto/release-key.pem
chmod 600 ~/.motto/release-key.pem
openssl pkey -in ~/.motto/release-key.pem -pubout -outform DER | tail -c 32 | base64 -w0
```

Replace `release-key.pub` only with a signed transition release. Rotating the pin without a transition breaks updates.

## Build a release

```bash
bash scripts/setup-tor-sidecar.sh
pnpm --filter @motto/desktop tauri build --bundles deb
RELEASE_SIGNING_KEY="$(cat ~/.motto/release-key.pem)" \
  bash scripts/release-manifest.sh 0.1.0 release "Motto 0.1.0" \
  linux-x86_64=target/release/bundle/deb/Motto_0.1.0_amd64.deb
```

Upload `release/*` to the GitHub Release tagged `v0.1.0`.

The GitHub workflow `Release` builds and signs the manifest for Linux x86_64, Windows x86_64, macOS x86_64, and macOS arm64 on `v*` tags using the `RELEASE_SIGNING_KEY` secret.

Windows and macOS artifacts are unsigned. Windows SmartScreen and macOS Gatekeeper warnings are expected. macOS may also block the nested Tor executable until the app is signed and notarized.

## Failure behavior

If Tor, GitHub, or signature verification fails, the app shows the manual release page. There is no cleartext fallback and no silent install.
