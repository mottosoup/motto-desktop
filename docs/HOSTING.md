# Reader PWA hosting

The testnet Reader PWA is hosted on Cloudflare Pages.

- Production URL: https://motto.mottosoup.com/
- Pages project: `motto-pwa`
- Fallback URL: https://motto-pwa.pages.dev/
- Demo comic chapter 1 (free): https://motto.mottosoup.com/chapter/0x28efdd7dfa1980db126073516cc92eb41384bb0a34047d01806f19baf6b391d8
- Demo comic chapter 2 (paid): https://motto.mottosoup.com/chapter/0xe67bb958bebf58b24c465982eb2618f9168287b803e49adbacf8b118ac1a7165
- Demo comic chapter 3 (paid): https://motto.mottosoup.com/chapter/0x1e8d61c38a34e594311066f97852825997a9026ca1c8d42de1379d8383f7cdd9
- Sei testnet contract: `0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999`

The custom domain uses a proxied CNAME to `motto-pwa.pages.dev`. The Pages project serves the SPA fallback and a `/arweave/*` function that proxies Arweave and serves the hosted comic manifests/content.

## Build and deploy

```bash
VITE_SEI_CHAIN_ID=1328 \
VITE_SEI_RPC_URL=https://evm-rpc-testnet.sei-apis.com \
VITE_MOTTO_MARKET_ADDRESS=0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999 \
VITE_ARWEAVE_GATEWAY=https://motto.mottosoup.com/arweave \
VITE_WALLETCONNECT_PROJECT_ID=feb8a0e30bb3716d5233f91ca58c4875 \
VITE_DEMO_CHAPTER_ID=0x28efdd7dfa1980db126073516cc92eb41384bb0a34047d01806f19baf6b391d8 \
VITE_DEMO_PUBLISHER=0x28972972eA7c8d436F2B522CE50819Cd523958Dc \
VITE_DEMO_PUBLISHER_NAME="Mina Park" \
VITE_DEMO_PUBLISHER_HANDLE=mina \
VITE_DEMO_PUBLISHER_BIO="Fantasy, quiet horror, and strange little adventures." \
pnpm --filter @motto/pwa build

cd apps/pwa
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=6772455916acf56249d86b99d6ea94ea \
  npx -y wrangler pages deploy dist --project-name motto-pwa --branch main
```

The deployed build is testnet-only. It is not private and does not use Tor. The external wallet provider may see the reader's IP.

## Hosted paid-flow verification

On 2026-12-11, a fresh funded testnet buyer completed the hosted flow against chapter `0xe67bb958bebf58b24c465982eb2618f9168287b803e49adbacf8b118ac1a7165`: external wallet connect, 0.001 SEI purchase, agent key release, HPKE unwrap, and decrypted page rendering. The buyer address was `0x9F051C819881fB4DB9e2c890E8D701D8Bc4844fb`.

## WalletConnect

The hosted build uses WalletConnect project ID `feb8a0e30bb3716d5233f91ca58c4875`.

In Reown Cloud, allow these origins for the project:

- `https://motto.mottosoup.com`
- `https://motto-pwa.pages.dev`
- `https://*.motto-pwa.pages.dev`
- `http://localhost:4173`

`localhost` is permitted by WalletConnect by default; the production origins must be allowlisted before relying on the hosted build.
