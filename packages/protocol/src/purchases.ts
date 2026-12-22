import {
  decodeEventLog,
  keccak256,
  padHex,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { mottoMarketAbi } from "./abi.js";

const knownDeployments: Record<string, bigint> = {
  "1328:0xbf34d40781928de9f92accb6171fd1b6e04bb999": 0x11378e1en,
};

export function knownMarketDeploymentBlock(chainId: number, contract: Address): bigint {
  return knownDeployments[`${chainId}:${contract.toLowerCase()}`] ?? 0n;
}

export const purchaseLogChunkSize = 2000n;
export const purchaseLogBatchSize = 100;
export const purchasedTopic = keccak256(toHex("Purchased(bytes32,address,bytes,uint256)"));

export type PurchaseLogRange = { fromBlock: bigint; toBlock: bigint };

export type RawPurchaseLog = {
  topics: readonly Hex[];
  data: Hex;
  blockNumber: Hex;
  transactionHash: Hex;
  logIndex: Hex;
  removed?: boolean;
};

export type PurchasedLog = {
  chapterId: Hex;
  buyer: Address;
  blockNumber: bigint;
  transactionHash: Hex;
  logIndex: number;
};

export function purchaseLogRanges(fromBlock: bigint, toBlock: bigint): PurchaseLogRange[] {
  if (toBlock < fromBlock) return [];
  const ranges: PurchaseLogRange[] = [];
  for (let from = fromBlock; from <= toBlock; from += purchaseLogChunkSize) {
    const end = from + purchaseLogChunkSize - 1n;
    ranges.push({ fromBlock: from, toBlock: end < toBlock ? end : toBlock });
  }
  return ranges;
}

export function purchaseLogBatches(fromBlock: bigint, toBlock: bigint): PurchaseLogRange[][] {
  const ranges = purchaseLogRanges(fromBlock, toBlock);
  const batches: PurchaseLogRange[][] = [];
  for (let index = 0; index < ranges.length; index += purchaseLogBatchSize) {
    batches.push(ranges.slice(index, index + purchaseLogBatchSize));
  }
  return batches;
}

export function purchaseLogFilter(range: PurchaseLogRange, contract: Address, buyer: Address) {
  return {
    fromBlock: `0x${range.fromBlock.toString(16)}`,
    toBlock: `0x${range.toBlock.toString(16)}`,
    address: contract,
    topics: [purchasedTopic, null, padHex(buyer.toLowerCase() as Address, { size: 32 })],
  } as const;
}

export function decodePurchasedLog(log: RawPurchaseLog): PurchasedLog | undefined {
  try {
    const decoded = decodeEventLog({
      abi: mottoMarketAbi,
      eventName: "Purchased",
      topics: log.topics as [Hex, ...Hex[]],
      data: log.data,
    });
    if (decoded.eventName !== "Purchased") return undefined;
    const { chapterId, buyer } = decoded.args as { chapterId: Hex; buyer: Address };
    return {
      chapterId,
      buyer,
      blockNumber: BigInt(log.blockNumber),
      transactionHash: log.transactionHash,
      logIndex: Number(log.logIndex),
    };
  } catch {
    return undefined;
  }
}

export async function* scanPurchasedLogs(input: {
  contract: Address;
  buyer: Address;
  fromBlock: bigint;
  toBlock: bigint;
  getLogs: (batch: PurchaseLogRange[]) => Promise<RawPurchaseLog[][]>;
}): AsyncGenerator<{ purchases: PurchasedLog[]; scannedTo: bigint }> {
  for (const batch of purchaseLogBatches(input.fromBlock, input.toBlock)) {
    const results = await input.getLogs(batch);
    if (results.length !== batch.length) throw new Error("RPC log batch size mismatch");
    const purchases: PurchasedLog[] = [];
    for (const logs of results) {
      if (!Array.isArray(logs)) throw new Error("RPC log batch result invalid");
      for (const log of logs) {
        if (log.removed) continue;
        const decoded = decodePurchasedLog(log);
        if (decoded?.buyer.toLowerCase() !== input.buyer.toLowerCase()) continue;
        purchases.push(decoded);
      }
    }
    yield { purchases, scannedTo: batch[batch.length - 1]!.toBlock };
  }
}

export type StoredPurchaseIndex = {
  scannedTo: string;
  chapterIds: string[];
};

const reorgWindow = 64n;

export async function syncPurchaseLogs(input: {
  contract: Address;
  buyer: Address;
  startBlock: bigint;
  latest: bigint;
  stored?: StoredPurchaseIndex | undefined;
  getLogs: (batch: PurchaseLogRange[]) => Promise<RawPurchaseLog[][]>;
  onUpdate?: (
    index: StoredPurchaseIndex,
    progress: { scannedTo: bigint; latest: bigint; count: number },
  ) => void;
}): Promise<Hex[]> {
  const { buyer, contract, getLogs, latest, startBlock, stored } = input;
  let from = startBlock;
  if (stored) {
    const scannedTo = BigInt(stored.scannedTo);
    if (scannedTo > latest) {
      from = latest > reorgWindow ? latest - reorgWindow + 1n : startBlock;
    } else {
      from = scannedTo >= startBlock + reorgWindow ? scannedTo - reorgWindow + 1n : startBlock;
    }
  }
  if (from < startBlock) from = startBlock;
  const chapterIds = new Set<string>(stored?.chapterIds ?? []);
  if (from <= latest) {
    for await (const batch of scanPurchasedLogs({
      contract,
      buyer,
      fromBlock: from,
      toBlock: latest,
      getLogs,
    })) {
      for (const purchase of batch.purchases) chapterIds.add(purchase.chapterId);
      input.onUpdate?.(
        { scannedTo: batch.scannedTo.toString(), chapterIds: [...chapterIds] },
        { scannedTo: batch.scannedTo, latest, count: chapterIds.size },
      );
    }
  } else if (!stored) {
    input.onUpdate?.(
      { scannedTo: latest.toString(), chapterIds: [] },
      { scannedTo: latest, latest, count: 0 },
    );
  }
  return [...chapterIds] as Hex[];
}
