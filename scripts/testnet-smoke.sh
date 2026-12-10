#!/usr/bin/env bash
set -euo pipefail

rpc="${SEI_TESTNET_RPC_URL:-https://evm-rpc-testnet.sei-apis.com}"
contract="${MOTTO_MARKET_ADDRESS:?MOTTO_MARKET_ADDRESS is required}"
chain_id="$(cast chain-id --rpc-url "$rpc")"
code="$(cast code "$contract" --rpc-url "$rpc")"
if [[ "$chain_id" != "1328" ]]; then
  echo "expected Sei testnet chain 1328, got $chain_id" >&2
  exit 1
fi
if [[ "$code" == "0x" ]]; then
  echo "no contract code at $contract" >&2
  exit 1
fi
cast call "$contract" "MAX_AGENTS()(uint256)" --rpc-url "$rpc"
cast call "$contract" "AGENT_BPS()(uint256)" --rpc-url "$rpc"
echo "MottoMarket smoke check passed on Sei testnet"
