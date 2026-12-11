# Reader PWA hosting

The testnet Reader PWA is hosted on Cloudflare Pages.

- Production URL: https://motto.mottosoup.com/
- Pages project: `motto-pwa`
- Fallback URL: https://motto-pwa.pages.dev/
- Demo chapter: https://motto.mottosoup.com/chapter/0xb85a929d4b3a7508e4de96492b97e7bfbf15cfededc90dc0f263e48f90b17b83
- Sei testnet contract: `0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999`

The custom domain uses a proxied CNAME to `motto-pwa.pages.dev`. The Pages project serves the SPA fallback and a `/arweave/*` function that proxies Arweave and serves the demo manifest/content.

## Build and deploy

```bash
VITE_SEI_CHAIN_ID=1328 \
VITE_SEI_RPC_URL=https://evm-rpc-testnet.sei-apis.com \
VITE_MOTTO_MARKET_ADDRESS=0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999 \
VITE_ARWEAVE_GATEWAY=https://motto.mottosoup.com/arweave \
VITE_DEMO_CHAPTER_ID=0xb85a929d4b3a7508e4de96492b97e7bfbf15cfededc90dc0f263e48f90b17b83 \
pnpm --filter @motto/pwa build

cd apps/pwa
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=6772455916acf56249d86b99d6ea94ea \
  npx -y wrangler pages deploy dist --project-name motto-pwa --branch main
```

The deployed build is testnet-only. It is not private and does not use Tor. The external wallet provider may see the reader's IP.
