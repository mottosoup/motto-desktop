import type { Address, Hex, PublicClient } from "viem";
import {
  purchaseLogFilter,
  syncPurchaseLogs,
  type PurchaseLogRange,
  type RawPurchaseLog,
  type StoredPurchaseIndex,
} from "@motto/protocol";
import { hasMarket, marketAddress, marketDeploymentBlock, rpcUrl, sei } from "./config.js";

const INDEX_PREFIX = "motto.purchase-index.v1";

function indexKey(buyer: Address): string {
  return `${INDEX_PREFIX}:${sei.id}:${marketAddress?.toLowerCase()}:${buyer.toLowerCase()}`;
}

function loadIndex(key: string): StoredPurchaseIndex | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const value = JSON.parse(raw) as Partial<StoredPurchaseIndex>;
    if (typeof value.scannedTo !== "string" || !Array.isArray(value.chapterIds)) return undefined;
    if (!value.chapterIds.every((id): id is string => typeof id === "string")) return undefined;
    return { scannedTo: value.scannedTo, chapterIds: value.chapterIds };
  } catch {
    return undefined;
  }
}

function saveIndex(key: string, value: StoredPurchaseIndex): void {
  localStorage.setItem(key, JSON.stringify(value));
}

async function fetchLogsBatch(
  contract: Address,
  buyer: Address,
  batch: PurchaseLogRange[],
): Promise<RawPurchaseLog[][]> {
  const requests = batch.map((range, id) => ({
    jsonrpc: "2.0",
    id,
    method: "eth_getLogs",
    params: [purchaseLogFilter(range, contract, buyer)],
  }));
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(requests),
  });
  if (!response.ok) throw new Error(`Sei RPC returned ${response.status}.`);
  const payload = (await response.json()) as unknown;
  if (!Array.isArray(payload)) throw new Error("Sei RPC returned an invalid log batch.");
  const byId = new Map<number, { result?: RawPurchaseLog[]; error?: { message?: string } }>();
  for (const entry of payload) {
    if (entry && typeof entry === "object" && "id" in entry && typeof entry.id === "number") {
      byId.set(entry.id, entry as { result?: RawPurchaseLog[]; error?: { message?: string } });
    }
  }
  return batch.map((_, id) => {
    const entry = byId.get(id);
    if (!entry) throw new Error("Sei RPC omitted a log batch response.");
    if (entry.error) throw new Error(entry.error.message ?? "Sei RPC log query failed.");
    return entry.result ?? [];
  });
}

export async function syncPurchaseIndex(
  publicClient: Pick<PublicClient, "getBlockNumber">,
  buyer: Address,
  onProgress?: (progress: { scannedTo: bigint; latest: bigint; count: number }) => void,
): Promise<Hex[]> {
  if (!marketAddress || !hasMarket) throw new Error("Market address missing.");
  const contract = marketAddress;
  const latest = await publicClient.getBlockNumber();
  const key = indexKey(buyer);
  return syncPurchaseLogs({
    contract,
    buyer,
    startBlock: marketDeploymentBlock,
    latest,
    stored: loadIndex(key),
    getLogs: (batch) => fetchLogsBatch(contract, buyer, batch),
    onUpdate: (index, progress) => {
      saveIndex(key, index);
      onProgress?.(progress);
    },
  });
}
