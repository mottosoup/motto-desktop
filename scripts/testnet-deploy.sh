#!/usr/bin/env bash
set -euo pipefail

rpc="${SEI_TESTNET_RPC_URL:-https://evm-rpc-testnet.sei-apis.com}"
key="${DEPLOYER_PRIVATE_KEY:?DEPLOYER_PRIVATE_KEY is required}"
cd "$(dirname "$0")/../contracts"
forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$rpc" \
  --private-key "$key" \
  --broadcast
