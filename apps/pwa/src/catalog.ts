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
import { hasMarket, marketAddress, sei } from "./config.js";

export type CatalogChapter = {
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

async function loadChapter(
  publicClient: ReaderClient,
  id: Hex,
  chapter: OnChainChapter,
): Promise<CatalogChapter | undefined> {
  const market = marketAddress;
  if (!market || !hasMarket) return undefined;
  try {
    const raw = await withTimeout(fetchJson(arweaveIdFromBytes32(chapter.manifestTxId)), 5000);
    if (!raw) return undefined;
    const manifest = parseManifest(raw);
    if (manifest.chapterId !== id) return undefined;
    if (manifestHash(manifest) !== chapter.manifestHash) return undefined;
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
    } satisfies CatalogChapter;
  } catch {
    return undefined;
  }
}

async function readChapter(publicClient: ReaderClient, id: Hex): Promise<OnChainChapter> {
  return (await publicClient.readContract({
    address: marketAddress!,
    abi: mottoMarketAbi,
    functionName: "getChapter",
    args: [id],
  })) as OnChainChapter;
}

export async function fetchCatalog(
  publicClient: ReaderClient,
  publisher: Address,
): Promise<CatalogChapter[]> {
  if (!marketAddress || !hasMarket) throw new Error("Market address missing");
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

  const chapters = await Promise.all(
    [...byIndex.values()].map(async (candidates) => {
      for (const { id, chapter } of candidates) {
        const row = await loadChapter(publicClient, id, chapter);
        if (row) return row;
      }
      return undefined;
    }),
  );

  return chapters
    .filter((chapter): chapter is CatalogChapter => chapter !== undefined)
    .sort((a, b) => a.index - b.index);
}

export async function fetchChapter(
  publicClient: ReaderClient,
  id: Hex,
): Promise<CatalogChapter | undefined> {
  if (!marketAddress || !hasMarket) throw new Error("Market address missing");
  const chapter = await readChapter(publicClient, id);
  if (!chapter.exists) return undefined;
  return loadChapter(publicClient, id, chapter);
}

export function usePublisherCatalog(publisher?: Address) {
  const publicClient = usePublicClient({ chainId: sei.id });
  return useQuery({
    queryKey: ["catalog", sei.id, publisher],
    enabled: Boolean(publisher && publicClient && hasMarket),
    queryFn: () => fetchCatalog(publicClient!, publisher!),
    staleTime: 60_000,
    retry: 1,
  });
}

export type ChapterRevisions = {
  latestId: Hex;
  latestAt: number;
  count: number;
};

export async function fetchChapterRevisions(
  publicClient: ReaderClient,
  publisher: Address,
  chapterIndex: number,
): Promise<ChapterRevisions> {
  if (!marketAddress || !hasMarket) throw new Error("Market address missing");
  const market = marketAddress;
  const ids = (await publicClient.readContract({
    address: market,
    abi: mottoMarketAbi,
    functionName: "getPublisherChapters",
    args: [publisher],
  })) as readonly Hex[];
  const chapters = await Promise.all(
    ids.map(async (id) => {
      try {
        const chapter = await readChapter(publicClient, id);
        return chapter.exists && Number(chapter.chapterIndex) === chapterIndex
          ? { id, publishedAt: Number(chapter.publishedAt) }
          : undefined;
      } catch {
        return undefined;
      }
    }),
  );
  const matches = chapters
    .filter((entry): entry is { id: Hex; publishedAt: number } => entry !== undefined)
    .sort((a, b) => b.publishedAt - a.publishedAt || b.id.localeCompare(a.id));
  if (!matches[0]) throw new Error("No revisions found for this chapter.");
  return { latestId: matches[0].id, latestAt: matches[0].publishedAt, count: matches.length };
}
