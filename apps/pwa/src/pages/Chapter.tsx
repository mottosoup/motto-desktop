import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient, useReadContract, useSwitchChain, useWalletClient } from "wagmi";
import { formatEther, hexToBytes, sha256, type Hex } from "viem";
import {
  computeChapterId,
  contentMime,
  contentAd,
  decryptContent,
  generateHpkeKeyPair,
  keywrapInfo,
  manifestHash,
  mottoMarketAbi,
  openWithPrivateKey,
  parseManifest,
  unpackWrappedKey,
  verifyManifest,
} from "@motto/protocol";
import { arweaveIdFromBytes32, fetchBytes, fetchJson } from "../arweave.js";
import { hasMarket, marketAddress, sei } from "../config.js";
import { saveLibraryItem } from "../library.js";
import { loadKey, saveKey } from "../keystore.js";

type Chapter = {
  publisher: `0x${string}`;
  chapterIndex: bigint;
  manifestTxId: Hex;
  manifestHash: Hex;
  contentHash: Hex;
  plaintextHash: Hex;
  price: bigint;
  free: boolean;
  exists: boolean;
};

type Purchase = {
  buyer: `0x${string}`;
  buyerHpkePublicKey: Hex;
  wrappedKey: Hex;
  released: boolean;
  refunded: boolean;
  exists: boolean;
};

export function ChapterPage() {
  const { chapterId: rawId } = useParams();
  const chapterId = rawId as Hex | undefined;
  const { address, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: sei.id });
  const { data: walletClient } = useWalletClient();
  const [contentUrl, setContentUrl] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [buying, setBuying] = useState(false);
  const readRef = useRef("");

  const chapterQuery = useReadContract({
    chainId: sei.id,
    address: marketAddress,
    abi: mottoMarketAbi,
    functionName: "getChapter",
    args: chapterId ? [chapterId] : undefined,
    query: { enabled: Boolean(hasMarket && chapterId) },
  });
  const chapter = chapterQuery.data as Chapter | undefined;

  const purchaseQuery = useReadContract({
    chainId: sei.id,
    address: marketAddress,
    abi: mottoMarketAbi,
    functionName: "getPurchase",
    args: chapterId && address ? [chapterId, address] : undefined,
    query: { enabled: Boolean(hasMarket && chapterId && address) },
  });
  const purchase = purchaseQuery.data as Purchase | undefined;

  const manifestQuery = useQuery({
    queryKey: ["manifest", chapter?.manifestTxId],
    enabled: Boolean(chapter?.exists && chapter.manifestTxId && chapter.manifestTxId !== `0x${"0".repeat(64)}`),
    queryFn: async () => {
      if (!chapter) throw new Error("chapter missing");
      const raw = await fetchJson(arweaveIdFromBytes32(chapter.manifestTxId));
      const manifest = parseManifest(raw);
      if (manifest.chapterId !== chapterId) throw new Error("manifest chapter mismatch");
      if (manifestHash(manifest) !== chapter.manifestHash) throw new Error("manifest hash mismatch");
      if (!(await verifyManifest(manifest))) throw new Error("manifest signature invalid");
      const expected = computeChapterId({
        chainId: sei.id,
        contract: marketAddress!,
        publisher: chapter.publisher,
        contentHash: chapter.contentHash,
        chapterIndex: Number(chapter.chapterIndex),
      });
      if (expected !== chapterId) throw new Error("chapter id mismatch");
      return manifest;
    },
  });
  const manifest = manifestQuery.data;

  async function showFree(content: string, expectedHash: Hex) {
    const bytes = await fetchBytes(content);
    const hash = sha256(bytes);
    if (hash !== expectedHash) throw new Error("content hash mismatch");
    const blob = new Blob([bytes as BlobPart], { type: contentMime(bytes) });
    setContentUrl(URL.createObjectURL(blob));
  }

  async function readPaid() {
    if (!chapter || !manifest || manifest.type !== "motto.chapter.paid" || !purchase?.released || !address) return;
    if (!marketAddress) return;
    if (readRef.current === `${chapterId}:${purchase.wrappedKey}`) return;
    readRef.current = `${chapterId}:${purchase.wrappedKey}`;
    setStatus("Decrypting chapter…");
    try {
      const pair = await loadKey(chapterId!);
      if (!pair) throw new Error("This device does not have the chapter key. Rewrap support is coming.");
      const wrapped = unpackWrappedKey(hexToBytes(purchase.wrappedKey));
      const info = keywrapInfo({
        chainId: sei.id,
        contract: marketAddress,
        chapterId: chapterId!,
        buyer: address,
        buyerHpkePublicKey: pair.publicKey,
        manifestHash: chapter.manifestHash,
      });
      const key = await openWithPrivateKey({
        privateKey: pair.privateKey,
        enc: wrapped.enc,
        ciphertext: wrapped.ciphertext,
        info,
      });
      const ciphertext = await fetchBytes(manifest.content);
      if (sha256(ciphertext) !== manifest.contentHash) throw new Error("ciphertext hash mismatch");
      const ad = contentAd({
        chainId: sei.id,
        contract: marketAddress,
        publisher: chapter.publisher,
        chapterIndex: Number(chapter.chapterIndex),
        plaintextHash: manifest.plaintextHash as Hex,
      });
      const plaintext = decryptContent({ ciphertext, key, ad });
      if (sha256(plaintext) !== manifest.plaintextHash) throw new Error("plaintext hash mismatch");
      const blob = new Blob([plaintext as BlobPart], { type: contentMime(plaintext) });
      setContentUrl(URL.createObjectURL(blob));
      setStatus("");
      saveLibraryItem({
        chapterId: chapterId!,
        title: manifest.title,
        publisher: chapter.publisher,
        content: manifest.content,
        savedAt: Date.now(),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not decrypt chapter");
      setStatus("");
    }
  }

  useEffect(() => {
    if (manifest?.type === "motto.chapter.free" && chapter && !contentUrl) {
      showFree(manifest.content, manifest.contentHash as Hex).catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "Could not load chapter");
      });
    }
  }, [manifest, chapter, contentUrl]);

  useEffect(() => {
    if (purchase?.released && manifest) {
      readPaid().catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "Could not read chapter");
      });
    }
  }, [purchase?.released, purchase?.wrappedKey, manifest]);

  useEffect(() => {
    if (!purchase?.exists || purchase.released || purchase.refunded) return;
    const timer = window.setInterval(() => {
      void purchaseQuery.refetch();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [purchase?.exists, purchase?.released, purchase?.refunded, purchaseQuery.refetch]);

  async function buy() {
    if (!chapter || !manifest || manifest.type !== "motto.chapter.paid") return;
    if (!address || !walletClient || !publicClient || !marketAddress) {
      setError("Connect an external wallet first.");
      return;
    }
    setBuying(true);
    setError("");
    if (chainId !== sei.id) {
      try {
        await switchChainAsync({ chainId: sei.id });
      } catch (cause) {
        setBuying(false);
        setError(cause instanceof Error ? cause.message : "Switch your wallet to Sei testnet.");
        return;
      }
    }
    setStatus("Creating chapter key…");
    try {
      const pair = await generateHpkeKeyPair();
      await saveKey(chapterId!, pair);
      setStatus("Waiting for wallet…");
      const hash = await walletClient.writeContract({
        address: marketAddress,
        abi: mottoMarketAbi,
        functionName: "purchase",
        args: [chapterId!, `0x${Array.from(pair.publicKey, (byte) => byte.toString(16).padStart(2, "0")).join("")}`],
        value: chapter.price,
      });
      setStatus("Waiting for confirmation…");
      await publicClient.waitForTransactionReceipt({ hash });
      setStatus("Waiting for an agent to release the key…");
      await purchaseQuery.refetch();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Purchase failed");
      setStatus("");
    } finally {
      setBuying(false);
    }
  }

  if (!chapterId) return <p className="error">Invalid chapter link.</p>;
  if (!hasMarket) {
    return (
      <section className="chapter">
        <p className="eyebrow">Configuration</p>
        <h1>Market address missing</h1>
        <p>Set <code>VITE_MOTTO_MARKET_ADDRESS</code> before opening chapters.</p>
      </section>
    );
  }

  return (
    <section className="chapter">
      <Link to="/" className="back">← Open another link</Link>
      {chapterQuery.isLoading ? <p>Reading Sei…</p> : null}
      {chapterQuery.error ? <p className="error">{chapterQuery.error.message}</p> : null}
      {chapter && !chapter.exists ? <p className="error">Chapter not found on this network.</p> : null}
      {manifest ? (
        <>
          <p className="eyebrow">{manifest.publisher}</p>
          <h1>{manifest.title}</h1>
          <p className="price">
            {manifest.type === "motto.chapter.free" ? "Free" : `${formatEther(chapter!.price)} SEI`}
          </p>
          {error ? <p className="error">{error}</p> : null}
          {status ? <p className="status">{status}</p> : null}
          {contentUrl ? (
            <div className="content">
              <img src={contentUrl} alt={manifest.title} />
            </div>
          ) : manifest.type === "motto.chapter.paid" ? (
            <div className="buy-panel">
              <p>Buying gives your wallet an entitlement. An agent releases the chapter key after payment.</p>
              <button disabled={buying || purchase?.released} onClick={buy}>
                {purchase?.released ? "Purchased" : buying ? "Purchasing…" : "Buy chapter"}
              </button>
              {buying || purchase?.released ? <small>Key release can take a few moments.</small> : null}
            </div>
          ) : (
            <p>Loading free chapter…</p>
          )}
          <p className="fine">
            This PWA is not private. For Tor-only access, use the native desktop client.
          </p>
        </>
      ) : null}
    </section>
  );
}
