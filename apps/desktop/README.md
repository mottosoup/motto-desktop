# Motto Desktop

Tauri 2 native client for the Motto V1 reader, publisher, and public-agent surfaces.

## Run

```bash
pnpm --filter @motto/desktop tauri dev
```

The app expects a local Tor SOCKS5 proxy. The default is `socks5h://127.0.0.1:9050`.

## Current capabilities

- Tor-only Sei RPC, Arweave fetch, update checks, and update downloads
- Tor exit verification
- Sei chain and block check
- Arweave diagnostic fetch
- Signed GitHub Release checks and verified downloads
- Reader, Publisher, and Public Agent surfaces

Wallet connection, publishing, and the agent engine desktop integration are next. There is no direct clearnet fallback.

Release verification is documented in [docs/RELEASE.md](../../docs/RELEASE.md).
