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

async function fetchCatalog(publicClient: NonNullable<ReturnType<typeof usePublicClient>>, publisher: Address, allChapters = false) {
  if (!marketAddress || !hasMarket) return [];
  const market = marketAddress;
  const ids = (await publicClient.readContract({
    address: market,
    abi: mottoMarketAbi,
    functionName: "getPublisherChapters",
    args: [publisher],
  })) as readonly Hex[];

  const onChain = await Promise.all(
    ids.map(async (id) => {
      try {
        const chapter = (await publicClient.readContract({
          address: market,
          abi: mottoMarketAbi,
          functionName: "getChapter",
          args: [id],
        })) as OnChainChapter;
        return chapter.exists ? { id, chapter } : undefined;
      } catch {
        return undefined;
      }
    }),
  );

  const byIndex = new Map<number, { id: Hex; chapter: OnChainChapter }>();
  for (const entry of onChain) {
    if (!entry) continue;
    const index = Number(entry.chapter.chapterIndex);
    const current = byIndex.get(index);
    const published = Number(entry.chapter.publishedAt);
    const currentPublished = current ? Number(current.chapter.publishedAt) : -1;
    if (!current || published > currentPublished || (published === currentPublished && entry.id > current.id)) {
      byIndex.set(index, entry);
    }
  }

  const candidates = allChapters
    ? [...new Map(onChain.filter((entry): entry is { id: Hex; chapter: OnChainChapter } => Boolean(entry)).map((entry) => [entry.id, entry])).values()]
    : [...byIndex.values()];

  const rows = await Promise.all(
    candidates.map(async ({ id, chapter }) => {
      try {
        const raw = await fetchJson(arweaveIdFromBytes32(chapter.manifestTxId));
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
    }),
  );
  return rows
    .filter((row): row is NativeCatalogChapter => row !== undefined)
    .sort((a, b) => a.index - b.index || a.publishedAt - b.publishedAt);
}

export function useNativeCatalog(publisher?: Address, allChapters = false) {
  const publicClient = usePublicClient({ chainId: sei.id });
  return useQuery({
    queryKey: ["native-catalog", sei.id, publisher, allChapters],
    enabled: Boolean(publisher && publicClient && hasMarket),
    queryFn: () => fetchCatalog(publicClient!, publisher!, allChapters),
    staleTime: 60_000,
    retry: 1,
  });
}
