export type DesktopSettings = {
  anonymous: boolean;
  proxy: string;
  rpcUrl: string;
  gateway: string;
  contract: string;
};

const defaultGateway = import.meta.env.VITE_ARWEAVE_GATEWAY ?? "https://arweave.net";

export const defaultSettings: DesktopSettings = {
  anonymous: true,
  proxy: "socks5h://127.0.0.1:19050",
  rpcUrl: "https://evm-rpc-testnet.sei-apis.com",
  gateway: defaultGateway,
  contract: "0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999",
};

const KEY = "motto.desktop.settings";

export function loadSettings(): DesktopSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSettings;
    const settings = { ...defaultSettings, ...(JSON.parse(raw) as Partial<DesktopSettings>) };
    if (settings.proxy === "socks5h://127.0.0.1:9050") settings.proxy = defaultSettings.proxy;
    return settings;
  } catch {
    return defaultSettings;
  }
}

export function networkProxy(settings: DesktopSettings): string {
  return settings.anonymous ? settings.proxy : "";
}

export function saveSettings(settings: DesktopSettings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
