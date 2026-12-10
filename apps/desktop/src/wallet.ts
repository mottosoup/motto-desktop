import { invoke } from "@tauri-apps/api/core";
import { createConfig } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { custom, defineChain, type Address } from "viem";
import { loadSettings } from "./settings.js";
import { SEI_MAINNET, SEI_TESTNET } from "@motto/protocol";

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

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID;
const selected = Number(import.meta.env.VITE_SEI_CHAIN_ID ?? 1329);

export const sei = selected === 1328 ? testnet : mainnet;
export const marketAddress = import.meta.env.VITE_MOTTO_MARKET_ADDRESS as Address | undefined;
export const hasMarket = Boolean(
  marketAddress && marketAddress !== "0x0000000000000000000000000000000000000000",
);

const torTransport = custom({
  async request({ method, params }) {
    const settings = loadSettings();
    return invoke("sei_rpc", {
      proxy: settings.proxy,
      rpcUrl: settings.rpcUrl,
      method,
      params: params ?? [],
    });
  },
});

export const config = createConfig({
  chains: [mainnet, testnet],
  connectors: [injected(), ...(projectId ? [walletConnect({ projectId, showQrModal: true })] : [])],
  transports: {
    1329: torTransport,
    1328: torTransport,
  },
  ssr: false,
});
