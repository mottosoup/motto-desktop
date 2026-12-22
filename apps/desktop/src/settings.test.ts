import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings, loadSettings, networkProxy, saveSettings } from "./settings.js";

const values = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, value),
  removeItem: (key: string) => values.delete(key),
  clear: () => values.clear(),
});

describe("connection mode settings", () => {
  beforeEach(() => values.clear());

  it("defaults to anonymous mode with the Tor proxy", () => {
    const settings = loadSettings();
    expect(settings.anonymous).toBe(true);
    expect(networkProxy(settings)).toBe(defaultSettings.proxy);
  });

  it("connects directly when anonymous mode is off", () => {
    saveSettings({ ...defaultSettings, anonymous: false });
    const settings = loadSettings();
    expect(settings.anonymous).toBe(false);
    expect(networkProxy(settings)).toBe("");
  });

  it("keeps existing settings anonymous when the field is missing", () => {
    values.set(
      "motto.desktop.settings",
      JSON.stringify({ proxy: "socks5h://127.0.0.1:19050", gateway: "https://arweave.net" }),
    );
    expect(loadSettings().anonymous).toBe(true);
  });
});
