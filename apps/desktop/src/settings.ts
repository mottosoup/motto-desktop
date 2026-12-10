export type DesktopSettings = {
  proxy: string;
  rpcUrl: string;
  gateway: string;
  contract: string;
};

export const defaultSettings: DesktopSettings = {
  proxy: "socks5h://127.0.0.1:9050",
  rpcUrl: "https://evm-rpc-testnet.sei-apis.com",
  gateway: "https://arweave.net",
  contract: "0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999",
};

const KEY = "motto.desktop.settings";

export function loadSettings(): DesktopSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...defaultSettings, ...(JSON.parse(raw) as Partial<DesktopSettings>) } : defaultSettings;
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(settings: DesktopSettings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
