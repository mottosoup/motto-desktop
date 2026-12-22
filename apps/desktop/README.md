# Motto Desktop

Tauri 2 native client for the Motto V1 reader, publisher, and public-agent surfaces.

## Run

```bash
pnpm --filter @motto/desktop tauri dev
```

The app starts its bundled Tor sidecar on `127.0.0.1:19050`. The testnet default Arweave gateway is `https://motto.mottosoup.com/arweave`; override it in Settings or with `VITE_ARWEAVE_GATEWAY`.

## Current capabilities

- Tor-only Sei RPC, Arweave fetch, update checks, and update downloads
- Tor exit verification
- Sei chain and block check
- Arweave diagnostic fetch
- Signed GitHub Release checks and verified downloads
- Encrypted local wallet with Sei and Arweave keys
- Create, unlock, receive, send, and encrypted backup/restore
- Reader free-chapter viewing and paid-chapter purchase/decrypt flow with the local wallet
- Restore paid purchases from the local wallet's Purchased events on Sei
- Publisher: Tor Arweave upload, wallet-signed manifest, Sei publish; optional existing Arweave key import at wallet creation
- Public Agent status surface

The reader and publisher use the Tauri Tor RPC bridge for Sei and Arweave. Sei transactions and Arweave uploads are signed locally by the encrypted wallet; there is no WalletConnect or injected-wallet path in the native app. Paid publishing uses a prepare → open-offer → load-applications → publish flow. The native app can show the agent descriptor status and start/stop the bundled `motto-agent` sidecar with the selected Tor, Sei, and Arweave settings. The wallet stores the Arweave key encrypted and exports only an encrypted backup. There is no direct clearnet fallback for Motto traffic.

Release verification is documented in [docs/RELEASE.md](../../docs/RELEASE.md).
