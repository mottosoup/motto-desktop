/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MOTTO_MARKET_ADDRESS?: string;
  readonly VITE_SEI_CHAIN_ID?: string;
  readonly VITE_ARWEAVE_GATEWAY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
