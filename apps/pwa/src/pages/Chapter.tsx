import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient, useReadContract, useSwitchChain, useWalletClient } from "wagmi";
import { formatEther, hexToBytes, sha256, type Hex } from "viem";
import { useUsdPrices } from "../prices.js";
import {
  DEFAULT_FREE_PASSWORD,
  computeChapterId,
  contentMime,
  contentAd,
  decryptContent,
  decryptFreeContent,
  formatUsd,
  generateHpkeKeyPair,
  usdValue,
  keywrapInfo,
  manifestHash,
  mottoMarketAbi,
  openWithPrivateKey,
  parseManifest,
  unpackWrappedKey,
  verifyManifest,
} from "@motto/protocol";
import { arweaveIdFromBytes32, fetchBytes, fetchJson } from "../arweave.js";
import { fetchChapterRevisions } from "../catalog.js";
import { Cover } from "../components/Cover.js";
import { Icon } from "../components/Icon.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { ActionOverlay } from "../components/ActionOverlay.js";
import { WalletButton } from "../components/WalletButton.js";
import { hasMarket, marketAddress, sei } from "../config.js";
import { getDownload, saveDownload } from "../downloads.js";
import { saveLibraryItem } from "../library.js";
import { loadKey, saveKey } from "../keystore.js";
import { profileFor } from "../publishers.js";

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
  const prices = useUsdPrices();

  function priceLabel(value: bigint): string {
    return `${formatEther(value)} SEI${prices.data ? ` · ≈ ${formatUsd(usdValue(value, 18, prices.data.sei))}` : ""}`;
  }

  const { chapterId: rawId } = useParams();
  const chapterId = rawId as Hex | undefined;
  const { address, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: sei.id });
  const { data: walletClient } = useWalletClient();
  const [contentUrl, setContentUrl] = useState("");
  const [contentBlob, setContentBlob] = useState<Blob>();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [buying, setBuying] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [progress, setProgress] = useState(0);
  const [freePassword, setFreePassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordRequired, setPasswordRequired] = useState(false);
  const readRef = useRef("");
  const readerRef = useRef<HTMLDivElement>(null);
  const checkoutCloseRef = useRef<HTMLButtonElement>(null);
  const checkoutSheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showCheckout) return;
    checkoutCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowCheckout(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = checkoutSheetRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showCheckout]);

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
    queryKey: ["chapter-revisions", sei.id, chapter?.publisher, chapter?.chapterIndex.toString()],
    enabled: Boolean(paidChapter && chapter?.exists && publicClient && marketAddress),
    queryFn: () => fetchChapterRevisions(publicClient!, chapter!.publisher, Number(chapter!.chapterIndex)),
    staleTime: 60_000,
    retry: 1,
  });
  const superseded = Boolean(
    paidChapter && revisionsQuery.data && revisionsQuery.data.latestId.toLowerCase() !== chapterId?.toLowerCase(),
  );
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
  const publisher = chapter ? profileFor(chapter.publisher) : undefined;

  function show(blob: Blob) {
    setContentBlob(blob);
    setContentUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(blob);
    });
  }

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
    show(blob);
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
      show(blob);
      setStatus("");
      saveLibraryItem({
        chapterId: chapterId!,
        title: manifest.title,
        publisher: chapter.publisher,
        content: manifest.content,
        savedAt: Date.now(),
        needsKey: false,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not decrypt chapter");
      setStatus("");
    }
  }

  async function recoverAccess() {
    if (!chapterId || !address || !walletClient || !publicClient || !marketAddress || !hasMarket) {
      setError("Connect the buying wallet first.");
      return;
    }
    setRecovering(true);
    setError("");
    setStatus("Creating a recovery key…");
    try {
      if (chainId !== sei.id) await switchChainAsync({ chainId: sei.id });
      const pair = await generateHpkeKeyPair();
      await saveKey(chapterId, pair);
      const publicKey = `0x${Array.from(pair.publicKey, (byte) => byte.toString(16).padStart(2, "0")).join("")}` as Hex;
      const hash = await walletClient.writeContract({
        address: marketAddress,
        abi: mottoMarketAbi,
        functionName: "requestRewrap",
        args: [chapterId, publicKey],
        chain: sei,
      });
      setStatus("Waiting for an authorized agent to rewrap the key…");
      await publicClient.waitForTransactionReceipt({ hash });
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        const result = await purchaseQuery.refetch();
        if (result.data?.released && result.data.wrappedKey && !result.data.rewrapPending) {
          readRef.current = "";
          setStatus("Key restored.");
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 3000));
      }
      setStatus("");
      setError("Key recovery is still pending. Try again after an agent fulfills it.");
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : "Could not recover access.");
    } finally {
      setRecovering(false);
    }
  }

  useEffect(() => {
    document.body.classList.toggle("reading", Boolean(contentUrl));
    return () => document.body.classList.remove("reading");
  }, [contentUrl]);

  useEffect(() => {
    if (!contentUrl) return;
    const update = () => {
      const element = readerRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const scrollable = Math.max(rect.height - window.innerHeight, 1);
      const read = rect.bottom <= window.innerHeight ? rect.height : Math.min(Math.max(-rect.top, 0), scrollable);
      setProgress(Math.round((read / scrollable) * 100));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [contentUrl]);

  useEffect(() => {
    if (!chapterId) return;
    void getDownload(chapterId).then((record) => {
      if (record) {
        show(record.blob);
        setDownloaded(true);
      }
    });
  }, [chapterId]);

  useEffect(() => {
    if (manifest?.type !== "motto.chapter.free" || !chapter || contentUrl) return;
    const cached = manifest.encryption && manifest.access === "password" ? sessionStorage.getItem(passwordKey()) : undefined;
    if (manifest.encryption && manifest.access === "password" && !cached) {
      setPasswordRequired(true);
      return;
    }
    void showFree(manifest.content, manifest.contentHash as Hex, cached ?? undefined).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : "Could not load chapter");
    });
  }, [manifest, chapter, contentUrl]);

  useEffect(() => {
    if (purchase?.released && manifest && !contentUrl) {
      void readPaid();
    }
  }, [purchase?.released, purchase?.wrappedKey, manifest, contentUrl]);

  useEffect(() => {
    if (!purchase?.exists || purchase.released || purchase.refunded) return;
    const timer = window.setInterval(() => void purchaseQuery.refetch(), 3000);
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
        setError(cause instanceof Error ? cause.message : `Switch your wallet to ${sei.name}.`);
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
      setShowCheckout(false);
      setStatus("Waiting for an agent to release the key…");
      await purchaseQuery.refetch();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Purchase failed");
      setStatus("");
    } finally {
      setBuying(false);
    }
  }

  async function download() {
    if (!contentBlob || !chapterId || !manifest || !chapter) return;
    await saveDownload({
      chapterId,
      title: manifest.title,
      publisher: chapter.publisher,
      content: manifest.content,
      blob: contentBlob,
      savedAt: Date.now(),
    });
    setDownloaded(true);
  }

  if (!chapterId) return <p className="error">Invalid chapter link.</p>;
  if (!hasMarket) {
    return (
      <section className="screen">
        <p className="eyebrow">Configuration</p>
        <h1 className="screen-title">Market address missing</h1>
        <p>Set <code>VITE_MOTTO_MARKET_ADDRESS</code> before opening chapters.</p>
      </section>
    );
  }

  if (chapterQuery.isLoading || manifestQuery.isLoading) {
    return <LoadingScreen label="Reading chapter…" />;
  }
  if (manifest?.type === "motto.chapter.free" && chapter && !contentUrl && !error && !passwordRequired) {
    return <LoadingScreen label="Loading chapter content…" />;
  }

  const paid = manifest?.type === "motto.chapter.paid";
  const pending = Boolean(paid && purchase?.exists && !purchase.released && !purchase.refunded);
  const released = Boolean(paid && purchase?.released);
  const owned = released || Boolean(contentUrl);

  return (
    <section className="screen chapter-screen">
      <div className="topbar">
        <Link to={chapter ? `/publisher/${chapter.publisher}` : "/"} className="icon-btn" aria-label="Back">
          <Icon name="back" />
        </Link>
        <div className="topfill" />
        <button
          className="icon-btn"
          aria-label="Copy chapter link"
          onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/chapter/${chapterId}`)}
        >
          <Icon name="share" />
        </button>
      </div>

      {chapterQuery.error ? <div className="notice danger"><Icon name="warning" /><span>{chapterQuery.error.message}</span></div> : null}
      {manifestQuery.error ? <div className="notice danger"><Icon name="warning" /><span>{manifestQuery.error.message}</span></div> : null}
      {chapter && !chapter.exists ? <div className="notice danger"><Icon name="warning" /><span>Chapter not found on this network.</span></div> : null}

      {manifest && chapter ? (
        <div className="chapter-layout">
          <div className="chapter-main">
          <div className="title-head">
            <Cover title={manifest.title} seed={chapterId} />
            <div>
              <p className="eyebrow">{publisher?.name ?? chapter.publisher}</p>
              <h1>{manifest.title}</h1>
              <p className="byline">Chapter {Number(chapter.chapterIndex)} · {paid ? "Paid chapter" : "Free chapter"}</p>
              <div className="title-meta">
                {paid ? <span className="chip price-chip">{priceLabel(chapter.price)}</span> : <span className="chip mint">Free</span>}
                {paid && released && !contentUrl ? <span className="chip apricot">Key needed</span> : owned ? <span className="chip mint">{paid ? "Owned" : "Saved"}</span> : null}
                {pending ? <span className="chip apricot">Preparing</span> : null}
                {superseded ? <span className="chip apricot">Outdated revision</span> : null}
              </div>
              <p className="title-desc">
                {paid
                  ? "Published directly by the publisher. A network agent releases the chapter key after purchase."
                  : manifest.access === "password"
                    ? "Free to read with the chapter password. No wallet, purchase, or agent is required."
                    : "Free to read. No wallet, purchase, or agent is required."}
              </p>
            </div>
          </div>

          {error ? <div className="notice danger"><Icon name="warning" /><span>{error}</span></div> : null}
          {status ? <p className="status">{status}</p> : null}
          {superseded ? (
            <div className="notice warning">
              <Icon name="warning" />
              <span>This is an older revision. Buying it is disabled.</span>
              <Link className="text-btn" to={`/chapter/${revisionsQuery.data!.latestId}`}>Open latest revision</Link>
            </div>
          ) : revisionUnavailable ? (
            <div className="notice danger">
              <Icon name="warning" />
              <span>Could not verify whether this is the latest revision. Purchasing is blocked.</span>
              <button className="text-btn" onClick={() => void revisionsQuery.refetch()}>Retry</button>
            </div>
          ) : null}

          {passwordRequired ? (
            <form className="password-gate" onSubmit={(event) => {
              event.preventDefault();
              void showFree(manifest.content, manifest.contentHash as Hex, freePassword).catch((cause: unknown) => {
                setPasswordError(cause instanceof Error ? cause.message : "Incorrect password");
              });
            }}>
              <p className="eyebrow">Locked chapter</p>
              <h2>Password protected</h2>
              <p>Enter the chapter password for <strong>{manifest.title}</strong>.</p>
              <label>Password<input type="password" value={freePassword} onChange={(event) => { setFreePassword(event.target.value); setPasswordError(""); }} autoComplete="current-password" autoFocus /></label>
              <button className="btn primary" type="submit" disabled={!freePassword}>Unlock</button>
              {passwordError ? <div className="notice danger"><Icon name="warning" /><span>{passwordError}</span></div> : null}
            </form>
          ) : contentUrl ? (
            <>
              <div className="reading-progress" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
              <div className="reader-panel" ref={readerRef}>
                <img src={contentUrl} alt={manifest.title} onLoad={() => setProgress((current) => current || 0)} />
              </div>
              <div className="reader-end">
                <Icon name="check" />
                <div><strong>End of chapter</strong><span>{progress >= 99 ? "You’ve reached the end." : "Keep scrolling to finish."}</span></div>
              </div>
              <div className="reader-actions">
                <button className="btn secondary" onClick={() => void download()} disabled={downloaded}>
                  <Icon name="download" />
                  {downloaded ? "Downloaded" : "Download for offline"}
                </button>
                <Link className="btn primary" to={`/publisher/${chapter.publisher}`}>More from publisher</Link>
              </div>
            </>
          ) : paid ? (
            pending ? (
              <div className="delivery-card">
                <div className="section-title"><h2>Preparing your chapter</h2></div>
                <p className="muted small">Payment confirmed. An authorized agent is releasing the chapter key.</p>
                <div className="steps">
                  <div className="step done"><span className="dot">✓</span><div><strong>Payment confirmed</strong><span>Escrowed on Sei</span></div></div>
                  <div className="step current"><span className="dot">2</span><div><strong>Agent release</strong><span>Waiting for a key grant</span></div></div>
                  <div className="step"><span className="dot">3</span><div><strong>Ready to read</strong><span>Decrypts automatically</span></div></div>
                </div>
                <p className="fine">Keep this screen open until the key arrives.</p>
              </div>
            ) : released ? (
              <div className="delivery-card">
                <div className="section-title"><h2>Key not on this device</h2></div>
                <p className="muted small">This wallet owns the chapter, but the reading key is stored on the device that bought it. Request a rewrap to this device.</p>
                <button className="btn primary" disabled={recovering} onClick={() => void recoverAccess()}>
                  {recovering ? "Waiting for key…" : "Recover access"}
                </button>
                {status ? <p className="status">{status}</p> : null}
              </div>
            ) : superseded ? (
              <Link className="btn primary" to={`/chapter/${revisionsQuery.data!.latestId}`}>Open latest revision</Link>
            ) : revisionUnavailable ? (
              <button className="btn primary" onClick={() => void revisionsQuery.refetch()}>Retry revision check</button>
            ) : revisionsQuery.isLoading ? (
              <button className="btn primary" disabled>Checking latest revision…</button>
            ) : (
              <>
                <button className="btn primary" onClick={() => setShowCheckout(true)}>
                  Buy chapter — {priceLabel(chapter.price)}
                </button>
                <div className="notice neutral">
                  <Icon name="shield" />
                  <span>One wallet signature. Funds are escrowed until an agent releases the key.</span>
                </div>
              </>
            )
          ) : null}

          </div>
          <aside className="chapter-side">
            <div className="publisher-mini">
              <div className="store-mark">{publisher?.name.slice(0, 1).toUpperCase()}</div>
              <div className="grow">
                <p className="eyebrow">Publisher</p>
                <strong>{publisher?.name ?? chapter.publisher}</strong>
                <Link className="text-btn" to={`/publisher/${chapter.publisher}`}>Open publisher page</Link>
              </div>
            </div>
            <div className="detail-list">
              <div className="detail-row"><span>Delivery</span><strong>{paid ? "Network agent" : "Direct from Arweave"}</strong></div>
              <div className="detail-row"><span>Content hash</span><strong>{chapter.contentHash.slice(0, 10)}…</strong></div>
              <div className="detail-row"><span>Manifest</span><strong>{chapter.manifestTxId.slice(0, 10)}…</strong></div>
              <div className="detail-row"><span>Network</span><strong>{sei.name}</strong></div>
            </div>
          </aside>
        </div>
      ) : null}

      {showCheckout && manifest && chapter && paid ? (
        <div className="sheet-layer" role="dialog" aria-modal="true" aria-labelledby="checkout-title" onClick={(event) => { if (event.target === event.currentTarget) setShowCheckout(false); }}>
          <div className="sheet" ref={checkoutSheetRef}>
            <div className="sheet-handle" />
            <div className="sheet-head">
              <h2 id="checkout-title">Checkout</h2>
              <button ref={checkoutCloseRef} className="icon-btn" onClick={() => setShowCheckout(false)} aria-label="Close"><Icon name="close" /></button>
            </div>
            {error ? <div className="notice danger"><Icon name="warning" /><span>{error}</span></div> : null}
            <div className="checkout-card">
              <div className="checkout-item">
                <Cover title={manifest.title} seed={chapterId} />
                <div><h3>{manifest.title}</h3><p>{publisher?.name} · Chapter {Number(chapter.chapterIndex)}</p></div>
              </div>
              <div className="checkout-line"><span>Chapter</span><strong>{priceLabel(chapter.price)}</strong></div>
              <div className="checkout-line"><span>Network gas</span><strong>Paid to Sei</strong></div>
              <div className="checkout-line total"><span>Total</span><strong>{priceLabel(chapter.price)}</strong></div>
            </div>
            {address ? (
              <div className="wallet-line">
                <span className="store-mark ink"><Icon name="wallet" /></span>
                <div className="grow"><strong>{address.slice(0, 6)}…{address.slice(-4)}</strong><small>External wallet · Sei</small></div>
                <span className="chip mint">Connected</span>
              </div>
            ) : (
              <div className="checkout-wallet"><WalletButton /></div>
            )}
            <div className="review-note">
              <Icon name="shield" />
              <span>Motto never holds your funds or keys. The publisher does not need to be online.</span>
            </div>
            <button className="btn primary" disabled={buying || !address} onClick={() => void buy()}>
              {buying ? "Waiting for wallet…" : `Pay ${priceLabel(chapter.price)}`}
            </button>
            <button className="text-btn sheet-cancel" onClick={() => setShowCheckout(false)}>Cancel</button>
          </div>
        </div>
      ) : null}
      {buying ? <ActionOverlay title="Purchasing chapter" message={status || "Waiting for your wallet…"} /> : null}
    </section>
  );
}
