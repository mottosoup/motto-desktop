import { base64UrlEncode } from "@motto/protocol";
import { hexToBytes, type Hex } from "viem";
import type { FetchLike } from "./tor.js";

export function arweaveId(txId: Hex): string {
  return base64UrlEncode(hexToBytes(txId));
}

export async function fetchJson(fetcher: FetchLike, gateway: string, txId: string): Promise<unknown> {
  const response = await fetcher(`${gateway.replace(/\/$/, "")}/${txId}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Arweave ${response.status}`);
  return response.json();
}
