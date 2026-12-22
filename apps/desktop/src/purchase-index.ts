import { invoke } from "@tauri-apps/api/core";
import type { Address, Hex, PublicClient } from "viem";
import {
  purchaseLogFilter,
  syncPurchaseLogs,
  type PurchaseLogRange,
  type RawPurchaseLog,
  type StoredPurchaseIndex,
} from "@motto/protocol";
import { loadSettings, networkProxy } from "./settings.js";
import { hasMarket, marketAddress, marketDeploymentBlock, sei } from "./wallet.js";

const INDEX_PREFIX = "motto.desktop.purchase-index.v1";

type BatchEntry = {
  id?: number;
  result?: RawPurchaseLog[];
  error?: { message?: string };
};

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
  const settings = loadSettings();
  const requests = batch.map((range, id) => ({
    jsonrpc: "2.0",
    id,
    method: "eth_getLogs",
    params: [purchaseLogFilter(range, contract, buyer)],
  }));
  const response = await invoke<BatchEntry[]>("sei_rpc_batch", {
    proxy: networkProxy(settings),
    rpcUrl: settings.rpcUrl,
    requests,
  });
  if (!Array.isArray(response)) throw new Error("Sei RPC returned an invalid log batch.");
  const byId = new Map<number, BatchEntry>();
  for (const entry of response) {
    if (entry && typeof entry.id === "number") byId.set(entry.id, entry);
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
