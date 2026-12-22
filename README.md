# Motto Desktop

Open-source Motto desktop client and V1 protocol.

Motto is a non-custodial comics marketplace built on Sei and Arweave:

- Reader PWA: browser-based reading with WalletConnect over HTTPS.
- Native desktop: reader and publisher, with an encrypted local wallet and a bundled Tor sidecar for Sei and Arweave.
- Publishers can go offline after publishing; publisher-authorized agents release chapter keys.
- Revenue split: 95% publisher, 5% fulfilling agent.
- Free chapters are encrypted at rest with a client-embedded default key or a publisher-created password.

## Deployments

A Sei testnet deployment exists at `0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999` (chain `1328`). The testnet Reader PWA is hosted at https://motto.mottosoup.com/. A signed public release is available at https://github.com/mottosoup/motto-desktop/releases/tag/v0.1.3.

## Repository

The Sei contracts and invariant tests are in `contracts/`. The Reader PWA is in `apps/pwa/`. The native desktop client is in `apps/desktop/`. The public agent service is in `apps/agent/`. Signed release handling is documented in [docs/RELEASE.md](docs/RELEASE.md).

See [DISCLAIMER.md](DISCLAIMER.md) for risk, privacy, and licensing terms.
