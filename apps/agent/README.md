# Motto Agent

Public agent service for Motto V1.

## Required environment

```bash
SEI_RPC_URL=https://evm-rpc.sei-apis.com
MOTTO_MARKET_ADDRESS=0x...
AGENT_PRIVATE_KEY=0x...
MOTTO_TOR_PROXY=socks5h://127.0.0.1:9050
AGENT_DESCRIPTOR_TX=<43-character Arweave descriptor id>
```

Optional:

- `MOTTO_CHAIN_ID` — `1329` mainnet or `1328` testnet
- `MOTTO_ARWEAVE_GATEWAY`
- `AGENT_HPKE_KEY_FILE` — default `~/.motto/agent-hpke.json`
- `AGENT_DESCRIPTOR_FILE` — default `~/.motto/agent-descriptor.json`
- `MOTTO_FROM_BLOCK`
- `MOTTO_POLL_MS`
- `MOTTO_MAX_CHAPTERS`
- `MOTTO_MAX_CONCURRENT_RELEASES`
- `MOTTO_MAX_OFFERS_PER_HOUR`
- `MOTTO_CAPACITY_UNITS`

## Run

```bash
pnpm --filter @motto/agent dev
pnpm --filter @motto/agent dev -- --once
```

The agent:

- applies to open, unexpired publisher offers;
- watches purchases for chapters where it is authorized;
- verifies signed manifests;
- unwraps its HPKE key grant;
- wraps the chapter key to the buyer;
- calls `releaseKey`;
- handles rewrap requests.

All Sei RPC and Arweave traffic goes through the configured SOCKS5 proxy. There is no clearnet fallback.

The private key is a local service key. The desktop client must not embed or store it.
