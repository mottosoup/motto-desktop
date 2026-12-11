# Motto Desktop

Open-source Motto desktop client and V1 protocol. Pre-alpha. No production release.

Motto is a non-custodial comics marketplace built on Sei and Arweave:

- Reader PWA: normal browser, external wallet, HTTPS, explicitly non-private.
- Native desktop: reader and publisher, external wallet, Tor for Sei and Arweave, no native mobile.
- Publishers can go offline after publishing; publisher-authorized agents release chapter keys.
- 95% publisher, 5% fulfilling agent. No treasury.
- Free chapters are plaintext on Arweave and need no agent or wallet.
- No platform discovery, moderation, featured content, platform agents, or index.
- No reader agent, Seed & Earn, Iroh, P2P, onion fast path, or bridge in V1.

## Status

Design and implementation are pre-alpha. A Sei testnet deployment exists at `0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999` (chain `1328`). The testnet Reader PWA is hosted at https://motto.mottosoup.com/. There is no mainnet deployment and no real-money use. A pre-alpha signed public release is available at https://github.com/mottosoup/motto-desktop/releases/tag/v0.1.2.

The Sei contracts and invariant tests are in `contracts/`. The Reader PWA is in `apps/pwa/`. The native desktop client is in `apps/desktop/`. The public agent service is in `apps/agent/`. Signed release handling is documented in [docs/RELEASE.md](docs/RELEASE.md).

## Wallet and privacy

- External wallets only: injected wallets and optional WalletConnect. Motto does not generate or store wallet keys.
- A user without a wallet cannot buy paid chapters.
- Native traffic to Sei and Arweave is Tor-only.
- Native privacy is qualified: the external wallet provider may still see the user's IP.
- PWA traffic is ordinary HTTPS and is not private.
- No anonymity claim.

## Security

Do not use this project with real funds or real content before an independent smart contract audit and a documented remediation pass.

Report security issues through a private security advisory on this repository. Do not open a public issue with exploit details.

## License

No license is granted at this stage. The project is intended to be open source after the implementation is ready; until then, all rights are reserved.

## Disclaimer

Read [DISCLAIMER.md](DISCLAIMER.md). It is not legal advice. Counsel review is required before public deployment or commercial use.
