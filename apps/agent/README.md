# Motto Agent

Public agent service for Motto V1.

## Required environment

```bash
SEI_RPC_URL=https://evm-rpc.sei-apis.com
MOTTO_MARKET_ADDRESS=0x...
AGENT_PRIVATE_KEY=0x...
MOTTO_TOR_PROXY=socks5h://127.0.0.1:9050
AGENT_ARWEAVE_JWK_FILE=~/.motto/agent-arweave.json
```

Optional:

- `MOTTO_CHAIN_ID` — `1329` mainnet or `1328` testnet
- `MOTTO_ARWEAVE_GATEWAY`
- `AGENT_HPKE_KEY_FILE` — default `~/.motto/agent-hpke.json`
- `AGENT_DESCRIPTOR_FILE` — default `~/.motto/agent-descriptor.json`
- `AGENT_ARWEAVE_JWK_FILE` — default `~/.motto/agent-arweave.json`
- `MOTTO_FROM_BLOCK`
- `MOTTO_POLL_MS`
- `MOTTO_MAX_CHAPTERS`
- `MOTTO_MAX_CONCURRENT_RELEASES`
- `MOTTO_MAX_OFFERS_PER_HOUR`
- `MOTTO_CAPACITY_UNITS`

## Local full-flow E2E

```bash
cd contracts && forge build
cd .. && PATH="$HOME/.foundry/bin:$PATH" pnpm --filter @motto/agent e2e:local
```

## Standalone binary

```bash
pnpm --filter @motto/agent binary
```

This writes the sidecar used by the native desktop package.

## Live testnet E2E

```bash
SEI_TESTNET_PRIVATE_KEY=0x... MOTTO_MARKET_ADDRESS=0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999 \
  pnpm --filter @motto/agent e2e:testnet
```

## Run

```bash
pnpm --filter @motto/agent dev
pnpm --filter @motto/agent dev -- --once
```

On startup the agent publishes its signed descriptor to Arweave when `AGENT_DESCRIPTOR_TX` is not set, then applies to offers with that descriptor transaction.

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
