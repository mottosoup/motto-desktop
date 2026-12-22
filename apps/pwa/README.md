# Motto Reader PWA

Reader-only PWA for Motto V1.

## Run

```bash
cp .env.example .env
pnpm install
pnpm --filter @motto/pwa dev
```

Required environment:

- `VITE_SEI_CHAIN_ID` — `1329` mainnet or `1328` testnet
- `VITE_SEI_RPC_URL` — Sei EVM RPC
- `VITE_MOTTO_MARKET_ADDRESS` — deployed MottoMarket address
- `VITE_ARWEAVE_GATEWAY` — Arweave gateway
- `VITE_WALLETCONNECT_PROJECT_ID` — WalletConnect/Reown project ID for mobile/external wallet QR connections; allow the deployment origins in Reown Cloud

## Scope

- Atlas-based reader shell: followed publishers, publisher catalog, chapter detail, checkout, delivery, library, downloads, profile
- External wallets: injected EIP-6963 wallets and optional WalletConnect
- Wallet keys remain in the external wallet
- Free chapters are readable without a wallet
- Paid chapters require an external wallet and agent key release
- Publishers are followed directly by link or address
- Traffic is ordinary HTTPS
- Local library, downloads, and HPKE private keys are stored in the browser

The PWA cannot decrypt a paid chapter without the local HPKE key. Rewrap support is in the native client and agent work.

## Browser E2E

```bash
cd contracts && forge build
cd .. && pnpm --filter @motto/pwa e2e:free
```

Starts a local Anvil chain, deploys MottoMarket, publishes a signed free chapter, serves its manifest/content through a local Arweave-compatible gateway, and verifies rendering in Chromium. The screenshot is written to `/tmp/motto-pwa-free.png`.

```bash
pnpm --filter @motto/pwa e2e:paid
```

Covers external-wallet purchase, agent key release, HPKE unwrap, content decryption, and rendering. Screenshot: `/tmp/motto-pwa-paid.png`.

## Deployment

Build with the target Sei network and contract address, then deploy the generated `dist` directory to Cloudflare Pages. The `_redirects` file provides the SPA fallback for chapter routes.
