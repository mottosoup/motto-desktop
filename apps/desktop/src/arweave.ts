import { base64UrlEncode } from "@motto/protocol";
import { invoke } from "@tauri-apps/api/core";
import { hexToBytes, type Hex } from "viem";
import { loadSettings, networkProxy } from "./settings.js";

export function arweaveIdFromBytes32(value: Hex): string {
  return base64UrlEncode(hexToBytes(value));
}

export function arweaveIdFromUri(uri: string): string {
  return uri.startsWith("ar://") ? uri.slice(5) : uri;
}

export async function fetchBalance(address: string): Promise<string> {
  const settings = loadSettings();
  return invoke<string>("arweave_balance", {
    proxy: networkProxy(settings),
    gateway: settings.gateway,
    address,
  });
}

export async function fetchJson<T>(txId: string): Promise<T> {
  const settings = loadSettings();
  const text = await invoke<string>("arweave_get", {
    proxy: networkProxy(settings),
    gateway: settings.gateway,
    txId,
  });
  return JSON.parse(text) as T;
}

export async function fetchBytes(uri: string): Promise<Uint8Array> {
  const settings = loadSettings();
  const encoded = await invoke<string>("arweave_get_base64", {
    proxy: networkProxy(settings),
    gateway: settings.gateway,
    txId: arweaveIdFromUri(uri),
  });
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
