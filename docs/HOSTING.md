# Reader PWA hosting

The testnet Reader PWA is hosted on Cloudflare Pages as static files.

- Production URL: https://motto.mottosoup.com/
- Pages project: `motto-pwa`
- Fallback URL: https://motto-pwa.pages.dev/
- Sei testnet contract: `0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999`

The custom domain uses a proxied CNAME to `motto-pwa.pages.dev`. The Pages project contains no Functions and no hosted content.

## Build and deploy

```bash
VITE_SEI_CHAIN_ID=1328 \
VITE_SEI_RPC_URL=https://evm-rpc-testnet.sei-apis.com \
VITE_MOTTO_MARKET_ADDRESS=0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999 \
VITE_ARWEAVE_GATEWAY=https://arweave.net \
VITE_WALLETCONNECT_PROJECT_ID=feb8a0e30bb3716d5233f91ca58c4875 \
pnpm --filter @motto/pwa build

cd apps/pwa
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=6772455916acf56249d86b99d6ea94ea \
  npx -y wrangler pages deploy dist --project-name motto-pwa --branch main
```

The deployed build is testnet-only. It is not private and does not use Tor. The external wallet provider may see the reader's IP.

## WalletConnect

The hosted build uses WalletConnect project ID `feb8a0e30bb3716d5233f91ca58c4875`.

In Reown Cloud, allow these origins for the project:

- `https://motto.mottosoup.com`
- `https://motto-pwa.pages.dev`
- `https://*.motto-pwa.pages.dev`
- `http://localhost:4173`

`localhost` is permitted by WalletConnect by default; the production origins must be allowlisted before relying on the hosted build.
