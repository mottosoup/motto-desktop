# Motto Desktop

Tauri 2 native client for the Motto V1 reader, publisher, and public-agent surfaces.

## Run

```bash
pnpm --filter @motto/desktop tauri dev
```

The app starts its bundled Tor sidecar on `127.0.0.1:19050`. Anonymous mode is on by default and routes app traffic through that proxy; the sidebar switch turns it off for direct connections. The default Arweave gateway is `https://arweave.net`; override it in Settings or with `VITE_ARWEAVE_GATEWAY`.

## Current capabilities

- Anonymous mode (default) for Sei RPC, Arweave fetch, prices, covers, update checks, and update downloads through Tor, with a sidebar switch for direct connections
- Tor exit verification in anonymous mode
- Sei chain and block check
- Arweave diagnostic fetch
- Signed GitHub Release checks and verified downloads
- Encrypted local wallet with Sei and Arweave keys
- Create, unlock, receive, send, and encrypted backup/restore
- Reader free-chapter viewing and paid-chapter purchase/decrypt flow with the local wallet
- Restore paid purchases from the local wallet's Purchased events on Sei
- Publisher: Arweave upload, wallet-signed manifest, Sei publish; optional existing Arweave key import at wallet creation
- Public Agent status surface

The reader and publisher use the Tauri RPC bridge for Sei and Arweave. Sei transactions and Arweave uploads are signed locally by the encrypted wallet; there is no WalletConnect or injected-wallet path in the native app. Paid publishing uses a prepare → open-offer → load-applications → publish flow. Anonymous mode routes those requests through Tor with no direct fallback; turning it off connects directly and exposes the user's IP to the contacted services. The bundled `motto-agent` service always requires its Tor proxy. The app shows agent descriptor status and can start/stop that service with the selected Tor, Sei, and Arweave settings. The wallet stores the Arweave key encrypted and exports only an encrypted backup.

Release verification is documented in [docs/RELEASE.md](../../docs/RELEASE.md).
