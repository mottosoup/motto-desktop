/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_SEI_CHAIN_ID?: string;
  readonly VITE_SEI_RPC_URL?: string;
  readonly VITE_MOTTO_MARKET_ADDRESS?: string;
  readonly VITE_ARWEAVE_GATEWAY?: string;
  readonly VITE_WALLETCONNECT_PROJECT_ID?: string;
  readonly VITE_DEMO_CHAPTER_ID?: string;
  readonly VITE_DEMO_PUBLISHER?: string;
  readonly VITE_DEMO_PUBLISHER_NAME?: string;
  readonly VITE_DEMO_PUBLISHER_HANDLE?: string;
  readonly VITE_DEMO_PUBLISHER_BIO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __APP_VERSION__: string;
