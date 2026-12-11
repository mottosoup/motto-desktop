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

export async function fetchCatalog(
  publicClient: NonNullable<ReturnType<typeof usePublicClient>>,
  publisher: Address,
): Promise<CatalogChapter[]> {
  if (!marketAddress || !hasMarket) return [];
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
        const chapter = (await publicClient.readContract({
          address: market,
          abi: mottoMarketAbi,
          functionName: "getChapter",
          args: [id],
        })) as OnChainChapter;
        if (!chapter.exists) return undefined;
        const raw = await fetchJson(arweaveIdFromBytes32(chapter.manifestTxId));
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
    }),
  );

  const byIndex = new Map<number, CatalogChapter>();
  for (const chapter of chapters) {
    if (!chapter) continue;
    const current = byIndex.get(chapter.index);
    if (!current || chapter.publishedAt > current.publishedAt || (chapter.publishedAt === current.publishedAt && chapter.id > current.id)) {
      byIndex.set(chapter.index, chapter);
    }
  }
  return [...byIndex.values()].sort((a, b) => a.index - b.index);
}

export function usePublisherCatalog(publisher?: Address) {
  const publicClient = usePublicClient({ chainId: sei.id });
  return useQuery({
    queryKey: ["catalog", sei.id, publisher],
    enabled: Boolean(publisher && publicClient && hasMarket),
    queryFn: () => fetchCatalog(publicClient!, publisher!),
  });
}
