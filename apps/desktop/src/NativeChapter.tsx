import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient, useReadContract } from "wagmi";
import { formatEther, hexToBytes, sha256, type Hex } from "viem";
import {
  DEFAULT_FREE_PASSWORD,
  computeChapterId,
  contentMime,
  contentAd,
  decryptContent,
  decryptFreeContent,
  formatUsd,
  generateHpkeKeyPair,
  keywrapInfo,
  manifestHash,
  mottoMarketAbi,
  openWithPrivateKey,
  parseManifest,
  unpackWrappedKey,
  verifyManifest,
  usdValue,
} from "@motto/protocol";
import { arweaveIdFromBytes32, fetchBytes, fetchJson } from "./arweave.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";
import { loadKey, saveKey } from "./keystore.js";
import { saveLibraryItem } from "./library.js";
import { useNativeWallet } from "./native-wallet.js";
import { useUsdPrices } from "./prices.js";
import { addActivity } from "./activity.js";
import { loadSettings } from "./settings.js";
import { NativeLoading } from "./NativeLoading.js";
import { ActionOverlay } from "./ActionOverlay.js";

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

export function NativeChapter({ chapterId, onBack, onOpenChapter }: { chapterId: Hex; onBack: () => void; onOpenChapter?: (id: Hex) => void }) {
  const { address, account, walletClient } = useNativeWallet();
  const prices = useUsdPrices();
  const publicClient = usePublicClient({ chainId: sei.id });
  const [contentUrl, setContentUrl] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [buying, setBuying] = useState(false);
  const [freePassword, setFreePassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordRequired, setPasswordRequired] = useState(false);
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
  const paidChapter = Boolean(chapter && !chapter.free);
  const revisionsQuery = useQuery({
    queryKey: ["native-chapter-revisions", sei.id, chapter?.publisher, chapter?.chapterIndex.toString()],
    enabled: Boolean(paidChapter && chapter?.exists && publicClient && marketAddress),
    queryFn: async () => {
      const ids = (await publicClient!.readContract({
        address: marketAddress!,
        abi: mottoMarketAbi,
        functionName: "getPublisherChapters",
        args: [chapter!.publisher],
      })) as readonly Hex[];
      const rows = await Promise.all(ids.map(async (id) => {
        try {
          const value = (await publicClient!.readContract({
            address: marketAddress!,
            abi: mottoMarketAbi,
            functionName: "getChapter",
            args: [id],
          })) as { chapterIndex: bigint; publishedAt: bigint; exists: boolean };
          return value.exists && Number(value.chapterIndex) === Number(chapter!.chapterIndex)
            ? { id, publishedAt: Number(value.publishedAt) }
            : undefined;
        } catch {
          return undefined;
        }
      }));
      const matches = rows.filter((row): row is { id: Hex; publishedAt: number } => row !== undefined).sort((a, b) => b.publishedAt - a.publishedAt || b.id.localeCompare(a.id));
      if (!matches[0]) throw new Error("No revisions found.");
      return matches[0];
    },
    staleTime: 60_000,
    retry: 1,
  });
  const superseded = Boolean(paidChapter && revisionsQuery.data && revisionsQuery.data.id.toLowerCase() !== chapterId.toLowerCase());
  const revisionUnavailable = Boolean(paidChapter && revisionsQuery.isError);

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

  function passwordKey(): string {
    if (!manifest || manifest.type !== "motto.chapter.free") return "";
    return manifest.passwordScope === "comic" && manifest.comicId
      ? `motto.password.comic.${manifest.comicId}`
      : `motto.password.chapter.${chapterId}`;
  }

  async function showFree(content: string, expectedHash: Hex, password?: string) {
    if (!manifest || manifest.type !== "motto.chapter.free" || !chapter) return;
    const bytes = await fetchBytes(content);
    if (sha256(bytes) !== expectedHash) throw new Error("content hash mismatch");
    let plaintext = bytes;
    if (manifest.encryption) {
      if (!manifest.plaintextHash || !manifest.salt || !manifest.iterations) {
        throw new Error("encrypted chapter metadata is incomplete");
      }
      const secret = password ?? (manifest.access === "default" ? DEFAULT_FREE_PASSWORD : "");
      if (!secret) {
        setPasswordRequired(true);
        return;
      }
      try {
        plaintext = decryptFreeContent({
          ciphertext: bytes,
          password: secret,
          salt: manifest.salt,
          iterations: manifest.iterations,
          plaintextHash: manifest.plaintextHash as Hex,
          chainId: sei.id,
          contract: marketAddress!,
          publisher: chapter.publisher,
          chapterIndex: Number(chapter.chapterIndex),
        });
      } catch {
        setPasswordError("Incorrect password");
        setPasswordRequired(true);
        return;
      }
      sessionStorage.setItem(passwordKey(), secret);
    }
    const blob = new Blob([plaintext as BlobPart], { type: contentMime(plaintext) });
    setContentUrl(URL.createObjectURL(blob));
    setPasswordRequired(false);
    setPasswordError("");
    saveLibraryItem({
      chapterId: chapterId!,
      title: manifest.title,
      publisher: chapter.publisher,
      content,
      savedAt: Date.now(),
    });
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
    if (manifest?.type !== "motto.chapter.free" || !chapter || contentUrl) return;
    const cached = manifest.encryption && manifest.access === "password" ? sessionStorage.getItem(passwordKey()) : undefined;
    if (manifest.encryption && manifest.access === "password" && !cached) {
      setPasswordRequired(true);
      return;
    }
    showFree(manifest.content, manifest.contentHash as Hex, cached ?? undefined).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : "Could not load chapter");
    });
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
    if (superseded) {
      setError("This is an outdated revision. Open the latest revision before buying.");
      return;
    }
    if (revisionUnavailable || revisionsQuery.isLoading) {
      setError("Could not verify this is the latest revision. Wait for the check and try again.");
      return;
    }
    if (!chapter || !manifest || manifest.type !== "motto.chapter.paid") return;
    if (!address || !account || !walletClient || !publicClient || !marketAddress) {
      setError("Unlock your wallet first.");
      return;
    }
    setBuying(true);
    setError("");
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
        account,
        chain: sei,
      });
      setStatus("Waiting for confirmation…");
      await publicClient.waitForTransactionReceipt({ hash });
      addActivity({
        id: crypto.randomUUID(),
        title: "Chapter purchased",
        asset: "SEI",
        amount: formatEther(chapter.price),
        direction: "out",
        txId: hash,
        at: Date.now(),
      });
      setStatus("Waiting for an agent to release the key…");
      await purchaseQuery.refetch();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Purchase failed");
      setStatus("");
    } finally {
      setBuying(false);
    }
  }

  if (!hasMarket) {
    return (
      <section className="chapter">
        <p className="eyebrow">Configuration</p>
        <h1>Market address missing</h1>
        <p>Set <code>VITE_MOTTO_MARKET_ADDRESS</code> before opening chapters.</p>
      </section>
    );
  }

  if (chapterQuery.isLoading || manifestQuery.isLoading) {
    return (
      <section className="chapter">
        <button className="back" onClick={onBack}>← Back to reader</button>
        <NativeLoading label="Reading chapter…" />
      </section>
    );
  }
  if (manifest?.type === "motto.chapter.free" && chapter && !contentUrl && !error && !passwordRequired) {
    return (
      <section className="chapter">
        <button className="back" onClick={onBack}>← Back to reader</button>
        <NativeLoading label="Loading chapter content…" />
      </section>
    );
  }

  return (
    <section className="chapter">
      <button className="back" onClick={onBack}>← Back to reader</button>
      {chapterQuery.error ? <p className="error">{chapterQuery.error.message}</p> : null}
      {chapter && !chapter.exists ? <p className="error">Chapter not found on this network.</p> : null}
      {manifest ? (
        <>
          <p className="eyebrow">{manifest.publisher}</p>
          <h1>{manifest.title}</h1>
          <p className="price">
            {manifest.type === "motto.chapter.free" ? "Free" : `${formatEther(chapter!.price)} SEI${prices.data ? ` · ≈ ${formatUsd(usdValue(chapter!.price, 18, prices.data.sei))}` : ""}`}
          </p>
          {error ? <p className="error">{error}</p> : null}
          {status ? <p className="status">{status}</p> : null}
          {superseded ? (
            <p className="error">This is an outdated revision. Buying it is disabled. {onOpenChapter ? <button className="link" onClick={() => onOpenChapter(revisionsQuery.data!.id)}>Open latest</button> : null}</p>
          ) : revisionUnavailable ? (
            <p className="error">Could not verify whether this is the latest revision. Buying is blocked.</p>
          ) : null}
          {passwordRequired ? (
            <form className="password-gate" onSubmit={(event) => {
              event.preventDefault();
              void showFree(manifest.content, manifest.contentHash as Hex, freePassword).catch((cause: unknown) => {
                setPasswordError(cause instanceof Error ? cause.message : "Incorrect password");
              });
            }}>
              <p className="eyebrow">Locked chapter</p>
              <h1>Password protected</h1>
              <p>Enter the chapter password for <strong>{manifest.title}</strong>.</p>
              <label>Password<input type="password" value={freePassword} onChange={(event) => { setFreePassword(event.target.value); setPasswordError(""); }} autoComplete="current-password" autoFocus /></label>
              <button type="submit" disabled={!freePassword}>Unlock</button>
              {passwordError ? <p className="error">{passwordError}</p> : null}
            </form>
          ) : contentUrl ? (
            <div className="content">
              <img src={contentUrl} alt={manifest.title} />
            </div>
          ) : manifest.type === "motto.chapter.paid" ? (
            <div className="buy-panel">
              <p>Buying gives your wallet an entitlement. An agent releases the chapter key after payment.</p>
              {superseded ? (
                onOpenChapter ? <button onClick={() => onOpenChapter(revisionsQuery.data!.id)}>Open latest</button> : null
              ) : revisionUnavailable ? (
                <button onClick={() => void revisionsQuery.refetch()}>Retry</button>
              ) : revisionsQuery.isLoading ? (
                <button disabled>Checking…</button>
              ) : (
                <button disabled={buying || purchase?.released} onClick={buy}>
                  {purchase?.released ? "Purchased" : buying ? "Purchasing…" : `Buy chapter${prices.data ? ` · ≈ ${formatUsd(usdValue(chapter!.price, 18, prices.data.sei))}` : ""}`}
                </button>
              )}
              {buying || purchase?.released ? <small>Key release can take a few moments.</small> : null}
            </div>
          ) : null}
          <p className="fine">
            Reader traffic and wallet signing stay on this device. Reader traffic uses {loadSettings().anonymous ? "the configured Tor proxy" : "a direct connection"}.
          </p>
        </>
      ) : null}
      {buying ? <ActionOverlay title="Buying chapter" message={status || "Waiting for Sei confirmation…"} /> : null}
    </section>
  );
}
