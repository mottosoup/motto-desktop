/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_SEI_CHAIN_ID?: string;
  readonly VITE_SEI_RPC_URL?: string;
  readonly VITE_MOTTO_MARKET_ADDRESS?: string;
  readonly VITE_ARWEAVE_GATEWAY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
