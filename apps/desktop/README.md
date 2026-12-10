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
- External wallet connection through WalletConnect when `VITE_WALLETCONNECT_PROJECT_ID` is set
- Reader free-chapter viewing and paid-chapter purchase/decrypt flow
- Free-chapter publisher: Arweave JWK import, Tor upload, wallet-signed manifest, Sei publish
- Public Agent status surface

The reader uses the Tauri Tor RPC bridge for Sei and Arweave. Wallet traffic is handled by the external wallet. Paid publishing uses a prepare → open-offer → load-applications → publish flow. The public-agent service runs separately. The native app can show its descriptor status and start/stop a configured `motto-agent` binary with the selected Tor, Sei, and Arweave settings. Arweave fees are paid by the publisher-imported Arweave key; the key is not persisted. There is no direct clearnet fallback for Motto traffic.

Release verification is documented in [docs/RELEASE.md](../../docs/RELEASE.md).
