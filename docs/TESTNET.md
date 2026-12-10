# Testnet validation

Motto targets Sei testnet, EVM chain ID `1328`.

## Fund the deployer

Use the official Sei testnet faucet and fund the deployer EVM address with testnet SEI:

https://docs.sei.io/learn/faucet

## Deploy

```bash
export SEI_TESTNET_RPC_URL=https://evm-rpc-testnet.sei-apis.com
export DEPLOYER_PRIVATE_KEY=0x...
bash scripts/testnet-deploy.sh
```

Record the deployed `MottoMarket` address.

## Smoke check

```bash
export MOTTO_MARKET_ADDRESS=0x...
bash scripts/testnet-smoke.sh
```

The smoke check asserts chain `1328`, contract code, `MAX_AGENTS`, and `AGENT_BPS`.

## Client validation

Set the deployed address in:

- `apps/pwa/.env` as `VITE_MOTTO_MARKET_ADDRESS`
- `apps/desktop/.env` as `VITE_MOTTO_MARKET_ADDRESS`
- `apps/agent` as `MOTTO_MARKET_ADDRESS`

Then exercise:

1. Free publish and read.
2. Paid publish and read with an agent.
3. Purchase, release, and decrypt.
4. Refund after the delay.
5. Rewrap.

Mainnet deployment remains blocked on an independent audit.
