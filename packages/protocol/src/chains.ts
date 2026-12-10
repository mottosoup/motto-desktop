export const SEI_MAINNET = {
  id: 1329,
  name: "Sei",
  rpcUrl: "https://evm-rpc.sei-apis.com",
  explorerUrl: "https://seitrace.com",
} as const;

export const SEI_TESTNET = {
  id: 1328,
  name: "Sei Testnet",
  rpcUrl: "https://evm-rpc-testnet.sei-apis.com",
  explorerUrl: "https://testnet.seitrace.com",
} as const;

export const SEI_CHAINS = [SEI_MAINNET, SEI_TESTNET] as const;
export type SeiChain = (typeof SEI_CHAINS)[number];

export function seiChain(chainId: number): SeiChain {
  const chain = SEI_CHAINS.find((candidate) => candidate.id === chainId);
  if (!chain) {
    throw new Error(`unsupported chain ${chainId}`);
  }
  return chain;
}
