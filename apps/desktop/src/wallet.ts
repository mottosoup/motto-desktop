import { invoke } from "@tauri-apps/api/core";
import { createConfig } from "wagmi";
import { custom, defineChain, type Address } from "viem";
import { loadSettings, networkProxy } from "./settings.js";
import { SEI_MAINNET, SEI_TESTNET, knownMarketDeploymentBlock } from "@motto/protocol";

const mainnet = defineChain({
  id: 1329,
  name: "Sei",
  nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
  rpcUrls: { default: { http: [SEI_MAINNET.rpcUrl] } },
  blockExplorers: { default: { name: "SeiTrace", url: SEI_MAINNET.explorerUrl } },
});

const testnet = defineChain({
  id: 1328,
  name: "Sei Testnet",
  nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
  rpcUrls: { default: { http: [SEI_TESTNET.rpcUrl] } },
  blockExplorers: { default: { name: "SeiTrace", url: SEI_TESTNET.explorerUrl } },
});

const selected = Number(import.meta.env.VITE_SEI_CHAIN_ID ?? 1328);

export const sei = selected === 1328 ? testnet : mainnet;
const configuredMarket = import.meta.env.VITE_MOTTO_MARKET_ADDRESS as Address | undefined;
export const marketAddress =
  configuredMarket ?? (selected === 1328 ? "0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999" : undefined);
export const hasMarket = Boolean(
  marketAddress && marketAddress !== "0x0000000000000000000000000000000000000000",
);

const configuredMarketBlock = import.meta.env.VITE_MOTTO_MARKET_BLOCK as string | undefined;
export const marketDeploymentBlock = configuredMarketBlock
  ? BigInt(configuredMarketBlock)
  : marketAddress
    ? knownMarketDeploymentBlock(sei.id, marketAddress)
    : 0n;

export const torTransport = custom({
  async request({ method, params }) {
    const settings = loadSettings();
    return invoke("sei_rpc", {
      proxy: networkProxy(settings),
      rpcUrl: settings.rpcUrl,
      method,
      params: params ?? [],
    });
  },
});

export const config = createConfig({
  chains: [mainnet, testnet],
  connectors: [],
  multiInjectedProviderDiscovery: false,
  transports: {
    1329: torTransport,
    1328: torTransport,
  },
  ssr: false,
});
