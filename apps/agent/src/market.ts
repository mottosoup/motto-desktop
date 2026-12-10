import { mottoMarketAbi } from "@motto/protocol";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { AgentConfig } from "./config.js";
import { createTorFetch } from "./tor.js";

export function createMarket(config: AgentConfig) {
  const chain = defineChain({
    id: config.chainId,
    name: "Sei",
    nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
    rpcUrls: { default: { http: [config.rpcUrl] } },
  });
  const account = privateKeyToAccount(config.privateKey as Hex);
  const transport = http(config.rpcUrl, { fetchFn: createTorFetch(config.proxy) });
  const publicClient = createPublicClient({ chain, transport });
  const walletClient = createWalletClient({ account, chain, transport });
  return {
    chain,
    account,
    address: config.contract as Address,
    abi: mottoMarketAbi,
    publicClient,
    walletClient,
  };
}

export type Market = ReturnType<typeof createMarket>;

export type ChapterView = {
  publisher: Address;
  chapterIndex: bigint;
  manifestTxId: Hex;
  manifestHash: Hex;
  price: bigint;
  free: boolean;
  exists: boolean;
  agents: readonly Address[];
};

export type PurchaseView = {
  buyer: Address;
  buyerHpkePublicKey: Hex;
  wrappedKey: Hex;
  pendingRewrapKey: Hex;
  released: boolean;
  refunded: boolean;
  rewrapPending: boolean;
  exists: boolean;
};
