/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MOTTO_MARKET_ADDRESS?: string;
  readonly VITE_SEI_CHAIN_ID?: string;
  readonly VITE_WALLETCONNECT_PROJECT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
