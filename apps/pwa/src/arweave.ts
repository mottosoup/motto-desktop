import { base64UrlEncode } from "@motto/protocol";
import { hexToBytes, type Hex } from "viem";
import { arweaveGateway } from "./config.js";

export function arweaveIdFromBytes32(value: Hex): string {
  return base64UrlEncode(hexToBytes(value));
}

export function arweaveUrl(value: string): string {
  if (value.startsWith("ar://")) {
    return `${arweaveGateway}/${value.slice(5)}`;
  }
  return value;
}

export async function fetchJson<T>(txId: string): Promise<T> {
  const response = await fetch(`${arweaveGateway}/${txId}`, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`Arweave fetch failed: ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function fetchBytes(uri: string): Promise<Uint8Array> {
  const response = await fetch(arweaveUrl(uri));
  if (!response.ok) {
    throw new Error(`Arweave content failed: ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}
