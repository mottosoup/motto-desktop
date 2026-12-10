import { createConfig, http } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { defineChain, type Address } from "viem";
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

const selected = Number(import.meta.env.VITE_SEI_CHAIN_ID ?? SEI_MAINNET.id);

export const sei = selected === SEI_TESTNET.id ? testnet : mainnet;

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID;
const connectors = [
  injected(),
  ...(projectId ? [walletConnect({ projectId, showQrModal: true })] : []),
];

export const config = createConfig({
  chains: [mainnet, testnet],
  connectors,
  transports: {
    1329: http(import.meta.env.VITE_SEI_RPC_URL ?? SEI_MAINNET.rpcUrl),
    1328: http(import.meta.env.VITE_SEI_RPC_URL ?? SEI_TESTNET.rpcUrl),
  },
  ssr: false,
});

export const marketAddress = import.meta.env.VITE_MOTTO_MARKET_ADDRESS as Address | undefined;

export const hasMarket = Boolean(
  marketAddress && marketAddress !== "0x0000000000000000000000000000000000000000",
);

export const arweaveGateway = import.meta.env.VITE_ARWEAVE_GATEWAY ?? "https://arweave.net";
