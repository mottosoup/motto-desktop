# Motto Desktop

Tauri 2 native shell for the Motto V1 reader, publisher, and public-agent surfaces.

## Run

```bash
pnpm --filter @motto/desktop tauri dev
```

The app expects a local Tor SOCKS5 proxy. The default is `socks5h://127.0.0.1:9050`.

## Current capabilities

- Tor-only Sei RPC and Arweave fetch commands
- Tor exit verification
- Sei chain and block check
- Arweave diagnostic fetch
- Reader, Publisher, and Public Agent surfaces

Wallet connection, publishing, and the agent engine are the next implementation milestones. There is no direct clearnet fallback.
