# Motto contracts

Foundry project for the Motto V1 Sei EVM contracts.

## Install

```bash
git submodule update --init --recursive
```

## Build and test

```bash
forge build
forge test
```

## Deploy

```bash
forge script script/Deploy.s.sol:Deploy --rpc-url "$SEI_RPC_URL" --broadcast
```

The contract is immutable: no proxy, admin, owner, pause, upgrade, or treasury. Mainnet deployment is blocked on an independent audit. The mainnet script requires `MOTTO_AUDIT_APPROVED=true` and chain `1329`; do not set it before the audit and remediation pass.
