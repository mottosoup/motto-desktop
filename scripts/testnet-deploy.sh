#!/usr/bin/env bash
set -euo pipefail

rpc="${SEI_TESTNET_RPC_URL:-https://evm-rpc-testnet.sei-apis.com}"
chain_id="$(cast chain-id --rpc-url "$rpc")"
if [[ "$chain_id" != "1328" ]]; then
  echo "refusing non-testnet chain $chain_id" >&2
  exit 1
fi
key="${DEPLOYER_PRIVATE_KEY:?DEPLOYER_PRIVATE_KEY is required}"
cd "$(dirname "$0")/../contracts"
forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$rpc" \
  --private-key "$key" \
  --broadcast
