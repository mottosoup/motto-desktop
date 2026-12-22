import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import {
  computeChapterId,
  manifestHash,
  mottoMarketAbi,
  parseManifest,
  verifyManifest,
  type ChapterManifest,
} from "@motto/protocol";
import { type Address, type Hex } from "viem";
import { arweaveIdFromBytes32, fetchJson } from "./arweave.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";

export type NativeCatalogChapter = {
  id: Hex;
  index: number;
  publisher: Address;
  price: bigint;
  free: boolean;
  publishedAt: number;
  title: string;
  manifest: ChapterManifest;
};

type OnChainChapter = {
  publisher: Address;
  chapterIndex: bigint;
  manifestTxId: Hex;
  manifestHash: Hex;
  contentHash: Hex;
  price: bigint;
  publishedAt: bigint;
  free: boolean;
  exists: boolean;
};

type ReaderClient = NonNullable<ReturnType<typeof usePublicClient>>;

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T | undefined> =>
  Promise.race([
    promise,
    new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), ms)),
  ]);

async function readChapter(publicClient: ReaderClient, id: Hex): Promise<OnChainChapter> {
  return (await publicClient.readContract({
    address: marketAddress!,
    abi: mottoMarketAbi,
    functionName: "getChapter",
    args: [id],
  })) as OnChainChapter;
}

async function loadChapter(
  publicClient: ReaderClient,
  id: Hex,
  chapter: OnChainChapter,
): Promise<NativeCatalogChapter | undefined> {
  const market = marketAddress;
  if (!market || !hasMarket) return undefined;
  try {
    const raw = await withTimeout(fetchJson(arweaveIdFromBytes32(chapter.manifestTxId)), 12000);
    if (!raw) return undefined;
    const manifest = parseManifest(raw);
    if (manifest.chapterId !== id || manifestHash(manifest) !== chapter.manifestHash) return undefined;
    if (!(await verifyManifest(manifest))) return undefined;
    const expected = computeChapterId({
      chainId: sei.id,
      contract: market,
      publisher: chapter.publisher,
      contentHash: chapter.contentHash,
      chapterIndex: Number(chapter.chapterIndex),
    });
    if (expected !== id) return undefined;
    return {
      id,
      index: Number(chapter.chapterIndex),
      publisher: chapter.publisher,
      price: chapter.price,
      free: chapter.free,
      publishedAt: Number(chapter.publishedAt),
      title: manifest.title,
      manifest,
    } satisfies NativeCatalogChapter;
  } catch {
    return undefined;
  }
}

export async function fetchChapter(
  publicClient: ReaderClient,
  id: Hex,
): Promise<NativeCatalogChapter | undefined> {
  if (!marketAddress || !hasMarket) throw new Error("Market address missing");
  const chapter = await readChapter(publicClient, id);
  if (!chapter.exists) return undefined;
  return loadChapter(publicClient, id, chapter);
}

async function fetchCatalog(publicClient: ReaderClient, publisher: Address, allChapters = false) {
  if (!marketAddress || !hasMarket) return [];
  const ids = (await publicClient.readContract({
    address: marketAddress,
    abi: mottoMarketAbi,
    functionName: "getPublisherChapters",
    args: [publisher],
  })) as readonly Hex[];

  const onChain = await Promise.all(
    ids.map(async (id) => {
      try {
        const chapter = await readChapter(publicClient, id);
        return chapter.exists ? { id, chapter } : undefined;
      } catch {
        return undefined;
      }
    }),
  );

  const byIndex = new Map<number, Array<{ id: Hex; chapter: OnChainChapter }>>();
  for (const entry of onChain) {
    if (!entry) continue;
    const index = Number(entry.chapter.chapterIndex);
    const list = byIndex.get(index) ?? [];
    list.push(entry);
    byIndex.set(index, list);
  }
  for (const list of byIndex.values()) {
    list.sort((a, b) => {
      const published = Number(b.chapter.publishedAt) - Number(a.chapter.publishedAt);
      return published !== 0 ? published : b.id.localeCompare(a.id);
    });
  }

  const rows = allChapters
    ? await Promise.all(
        [...new Map(onChain.filter((entry): entry is { id: Hex; chapter: OnChainChapter } => Boolean(entry)).map((entry) => [entry.id, entry])).values()]
          .map(({ id, chapter }) => loadChapter(publicClient, id, chapter)),
      )
    : await Promise.all(
        [...byIndex.values()].map(async (candidates) => {
          for (const { id, chapter } of candidates) {
            const row = await loadChapter(publicClient, id, chapter);
            if (row) return row;
          }
          return undefined;
        }),
      );

  return rows
    .filter((row): row is NativeCatalogChapter => row !== undefined)
    .sort((a, b) => a.index - b.index || a.publishedAt - b.publishedAt);
}

const CATALOG_CACHE = "motto.desktop.catalog.v1";

type StoredCatalogRow = Omit<NativeCatalogChapter, "price"> & { price: string };

function catalogCacheKey(publisher: Address, allChapters: boolean): string {
  return `${CATALOG_CACHE}:${sei.id}:${marketAddress?.toLowerCase()}:${publisher.toLowerCase()}:${allChapters ? "all" : "latest"}`;
}

function saveCatalogCache(publisher: Address, allChapters: boolean, rows: NativeCatalogChapter[]): void {
  try {
    const stored = rows.map(({ price, ...row }): StoredCatalogRow => ({ ...row, price: price.toString() }));
    localStorage.setItem(catalogCacheKey(publisher, allChapters), JSON.stringify({ savedAt: Date.now(), rows: stored }));
  } catch {
    return;
  }
}

function loadCatalogCache(
  publisher: Address,
  allChapters: boolean,
): { rows: NativeCatalogChapter[]; savedAt: number } | undefined {
  try {
    const raw = localStorage.getItem(catalogCacheKey(publisher, allChapters));
    if (!raw) return undefined;
    const value = JSON.parse(raw) as { savedAt?: unknown; rows?: unknown };
    if (typeof value.savedAt !== "number" || !Array.isArray(value.rows)) return undefined;
    const rows: NativeCatalogChapter[] = [];
    for (const item of value.rows) {
      if (!item || typeof item !== "object") return undefined;
      const row = item as Partial<StoredCatalogRow>;
      if (
        typeof row.id !== "string" ||
        typeof row.publisher !== "string" ||
        typeof row.price !== "string" ||
        typeof row.title !== "string" ||
        typeof row.index !== "number" ||
        typeof row.free !== "boolean" ||
        typeof row.publishedAt !== "number" ||
        typeof row.manifest !== "object" ||
        row.manifest === null
      ) {
        return undefined;
      }
      rows.push({ ...row, price: BigInt(row.price) } as NativeCatalogChapter);
    }
    return { rows, savedAt: value.savedAt };
  } catch {
    return undefined;
  }
}

export function useNativeCatalog(publisher?: Address, allChapters = false) {
  const publicClient = usePublicClient({ chainId: sei.id });
  const cached = useMemo(
    () => (publisher && marketAddress ? loadCatalogCache(publisher, allChapters) : undefined),
    [publisher, allChapters],
  );
  return useQuery({
    queryKey: ["native-catalog", sei.id, publisher, allChapters],
    enabled: Boolean(publisher && publicClient && hasMarket),
    queryFn: async () => {
      const rows = await fetchCatalog(publicClient!, publisher!, allChapters);
      saveCatalogCache(publisher!, allChapters, rows);
      return rows;
    },
    ...(cached ? { initialData: cached.rows, initialDataUpdatedAt: cached.savedAt } : {}),
    staleTime: 60_000,
    retry: 1,
  });
}
