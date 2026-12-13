import { useEffect, useRef, useState } from "react";
import { usePublicClient } from "wagmi";
import {
  AgentDescriptorSchema,
  DEFAULT_FREE_PASSWORD,
  buildFreeManifest,
  buildPaidManifest,
  computeChapterId,
  manifestHash,
  mottoMarketAbi,
  prepareFreeContent,
  preparePaidContent,
  selectedAgents,
  verifyAgentDescriptor,
  type ChapterManifest,
  type FreeAccess,
  type PasswordScope,
  type PaidChapterContent,
  type PreparedFreeContent,
  formatUsd,
  usdValue,
} from "@motto/protocol";
import { formatEther, parseEther, type Hex } from "viem";
import { AtlasIcon } from "./AtlasIcon.js";
import { coverImage, RemoteImage } from "./images.js";
import { useNativeCatalog, type NativeCatalogChapter } from "./catalog.js";
import { createComic, loadComics, loadUnfiledHidden, setChapterArchived, setUnfiledChapterArchived, type Comic } from "./comics.js";
import { NativeLoading } from "./NativeLoading.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";
import { arweaveIdToBytes32, quoteArweave } from "./publisher.js";
import { fetchBalance } from "./arweave.js";
import { formatAmount, isAffordable, totalArweave, totalSei } from "./publish-cost.js";
import { useUsdPrices } from "./prices.js";
import { Offers } from "./Offers.js";
import { useNativeWallet } from "./native-wallet.js";
import { usePublishJobs, publishStageLabel, type PublishJob, type StartInput } from "./publish-jobs.js";

type View =
  | { kind: "comics" }
  | { kind: "comic"; comicId: string }
  | { kind: "compose"; comicId: string }
  | { kind: "chapter"; comicId: string; key: string };

type ChapterRow = {
  key: string;
  index: number;
  title: string;
  job?: PublishJob | undefined;
  story?: NativeCatalogChapter | undefined;
};

type RevisionDraft = {
  id: Hex;
  title: string;
  index: number;
};

type PendingReview = {
  input: StartInput;
  contentBytes: number;
  manifestBytes: number;
  contentFee: bigint;
  manifestFee: bigint;
  arBalance: bigint;
  gas: bigint;
  gasPrice: bigint;
  seiBalance: bigint;
};

const unfiled: Comic = {
  id: "unfiled",
  title: "Older chapters",
  description: "Published before the comic library.",
  accent: "mint",
  createdAt: 0,
};

function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function Publisher({ onOpenChapter }: { onOpenChapter: (chapterId: Hex) => void }) {
  const { address, account, walletClient, arweaveJwk, arweaveAddress } = useNativeWallet();
  const publicClient = usePublicClient();
  const prices = useUsdPrices();
  const { jobs, start, resume, remove, lockedQueue } = usePublishJobs();
  const catalog = useNativeCatalog(address, true);
  const stories = catalog.data ?? [];
  const [comics, setComics] = useState<Comic[]>(loadComics);
  const [view, setView] = useState<View>({ kind: "comics" });
  const [newComic, setNewComic] = useState(false);
  const [comicTitle, setComicTitle] = useState("");
  const [comicDescription, setComicDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [chapterIndex, setChapterIndex] = useState("1");
  const [chainChapterIndex, setChainChapterIndex] = useState(1);
  const [mode, setMode] = useState<"free" | "paid">("free");
  const [price, setPrice] = useState("1");
  const [access, setAccess] = useState<FreeAccess>("default");
  const [freePassword, setFreePassword] = useState("");
  const [passwordScope, setPasswordScope] = useState<PasswordScope>("chapter");
  const [agentJson, setAgentJson] = useState("");
  const [prepared, setPrepared] = useState<PaidChapterContent | null>(null);
  const [preparedChapterId, setPreparedChapterId] = useState<Hex | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [quoting, setQuoting] = useState(false);
  const publishInFlight = useRef(false);
  const [resumeFile, setResumeFile] = useState<File | undefined>();
  const [revision, setRevision] = useState<RevisionDraft | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [unfiledHidden, setUnfiledHidden] = useState<string[]>(loadUnfiledHidden);
  const completed = jobs.filter((job) => job.stage === "done").length;

  function priceInputUsd(): string | undefined {
    if (!prices.data || !price) return undefined;
    try {
      return formatUsd(usdValue(parseEther(price), 18, prices.data.sei));
    } catch {
      return undefined;
    }
  }

  function priceLabel(value: bigint): string {
    const usd = prices.data ? usdValue(value, 18, prices.data.sei) : Number.NaN;
    return `${formatEther(value)} SEI${Number.isFinite(usd) ? ` · ≈ ${formatUsd(usd)}` : ""}`;
  }

  function jobPriceLabel(value: string): string {
    try {
      const usd = prices.data ? usdValue(parseEther(value), 18, prices.data.sei) : Number.NaN;
      return `${value} SEI${Number.isFinite(usd) ? ` · ≈ ${formatUsd(usd)}` : ""}`;
    } catch {
      return `${value} SEI`;
    }
  }

  useEffect(() => {
    if (completed > 0) void catalog.refetch();
  }, [completed, catalog.refetch]);

  useEffect(() => {
    const openActive = () => {
      const job = jobs.find((entry) => !["done", "error"].includes(entry.stage)) ?? jobs[0];
      setView(job ? { kind: "comic", comicId: job.comicId ?? "unfiled" } : { kind: "comics" });
    };
    if (sessionStorage.getItem("motto.publisher.view") === "chapters") {
      sessionStorage.removeItem("motto.publisher.view");
      openActive();
    }
    window.addEventListener("motto:show-publisher", openActive);
    return () => window.removeEventListener("motto:show-publisher", openActive);
  }, [jobs]);

  function rowsFor(comicId: string): ChapterRow[] {
    const rows: ChapterRow[] = [];
    const seen = new Set<string>();
    const comicJobs = jobs.filter((job) => comicId === "unfiled" ? !job.comicId || job.comicId === "unfiled" : job.comicId === comicId);
    for (const job of comicJobs) {
      const key = job.chapterId ?? job.id;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        key,
        index: job.displayIndex ?? job.chapterIndex,
        title: job.title,
        job,
        story: job.chapterId ? stories.find((story) => story.id === job.chapterId) : undefined,
      });
    }
    if (comicId === "unfiled") {
      for (const story of stories) {
        if (seen.has(story.id)) continue;
        if (jobs.some((job) => job.chapterId === story.id && job.comicId)) continue;
        seen.add(story.id);
        const storyJob = jobs.find((job) => job.chapterId === story.id);
        rows.push({ key: story.id, index: storyJob?.displayIndex ?? story.index, title: story.title, story });
      }
    }
    return rows.sort((a, b) => a.index - b.index);
  }

  function comicFor(id: string): Comic | undefined {
    return id === "unfiled" ? unfiled : comics.find((comic) => comic.id === id);
  }

  function clearCompose() {
    setFile(null);
    setTitle("");
    setChapterIndex("1");
    setChainChapterIndex(1);
    setMode("free");
    setPrice("1");
    setAccess("default");
    setFreePassword("");
    setPasswordScope("chapter");
    setAgentJson("");
    setPrepared(null);
    setPreparedChapterId(null);
    setStatus("");
    setError("");
    setResumeFile(undefined);
    setRevision(null);
  }

  function nextChainIndex(): number {
    return Math.max(0, ...stories.map((story) => story.index), ...jobs.map((job) => job.chapterIndex)) + 1;
  }

  function nextDisplayIndex(comicId: string): number {
    return Math.max(0, ...rowsFor(comicId).map((row) => row.index)) + 1;
  }

  function openNewChapter(comic: Comic) {
    clearCompose();
    setChapterIndex(String(nextDisplayIndex(comic.id)));
    setChainChapterIndex(nextChainIndex());
    setView({ kind: "compose", comicId: comic.id });
  }

  function startRevision(comic: Comic, story: NativeCatalogChapter) {
    const displayIndex = rowsFor(comic.id).find((row) => row.story?.id === story.id)?.index ?? story.index;
    clearCompose();
    setTitle(story.title);
    setChapterIndex(String(displayIndex));
    setChainChapterIndex(story.index);
    setMode(story.free ? "free" : "paid");
    setPrice(story.free ? "1" : formatEther(story.price));
    if (story.manifest.type === "motto.chapter.free" && story.manifest.encryption) {
      setAccess(story.manifest.access ?? "default");
      setPasswordScope(story.manifest.passwordScope ?? "chapter");
    }
    setRevision({ id: story.id, title: story.title, index: displayIndex });
    setView({ kind: "compose", comicId: comic.id });
  }

  function archiveChapter(comic: Comic, storyId: Hex, archived: boolean) {
    if (comic.id === "unfiled") {
      setUnfiledHidden(setUnfiledChapterArchived(storyId, archived));
      return;
    }
    setComics(setChapterArchived(comic.id, storyId, archived, comics));
  }

  function createNewComic() {
    if (!comicTitle.trim()) return;
    const next = createComic(comicTitle, comicDescription, comics);
    setComics(next);
    setComicTitle("");
    setComicDescription("");
    setNewComic(false);
    const comic = next[0];
    if (comic) setView({ kind: "comic", comicId: comic.id });
  }

  async function preparePaid() {
    setError("");
    if (!revision && (catalog.isLoading || catalog.error)) return setError("Load the publisher catalog before adding a chapter.");
    if (!file || !address || !marketAddress) return setError("Choose a chapter file and unlock your wallet.");
    const index = chainChapterIndex;
    if (!Number.isSafeInteger(index) || index < 1) return setError("Chapter index allocation failed.");
    setStatus("Preparing chapter ID…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const value = preparePaidContent({
        plaintext: bytes,
        chainId: sei.id,
        contract: marketAddress,
        publisher: address,
        chapterIndex: index,
      });
      setPrepared(value);
      setPreparedChapterId(computeChapterId({
        chainId: sei.id,
        contract: marketAddress,
        publisher: address,
        contentHash: value.contentHash,
        chapterIndex: index,
      }));
      setStatus("Chapter ID ready.");
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function reviewPublish(comic: Comic) {
    setError("");
    if (!hasMarket || !marketAddress) return setError("Market address is not configured.");
    if (!revision && (catalog.isLoading || catalog.error)) return setError("Load the publisher catalog before adding a chapter.");
    if (!file || !arweaveJwk || !address || !account || !walletClient || !publicClient || !arweaveAddress) return setError("Unlock your wallet and choose a chapter file.");
    setQuoting(true);
    setStatus("Checking network cost…");
    try {
      const displayIndex = Number(chapterIndex);
      if (!Number.isSafeInteger(displayIndex) || displayIndex < 1) throw new Error("Chapter number must be a positive whole number.");
      const effectiveTitle = title || file.name;
      let preparedFree: PreparedFreeContent | undefined;
      let paid: PaidChapterContent | undefined = mode === "paid" ? prepared ?? undefined : undefined;
      if (mode === "free") {
        if (access === "password" && freePassword.length < 4) throw new Error("Use a password with at least 4 characters.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        preparedFree = prepareFreeContent({
          plaintext: bytes,
          password: access === "default" ? DEFAULT_FREE_PASSWORD : freePassword,
          chainId: sei.id,
          contract: marketAddress,
          publisher: address,
          chapterIndex: chainChapterIndex,
        });
      } else if (!paid) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        paid = preparePaidContent({
          plaintext: bytes,
          chainId: sei.id,
          contract: marketAddress,
          publisher: address,
          chapterIndex: chainChapterIndex,
        });
        setPrepared(paid);
        setPreparedChapterId(computeChapterId({
          chainId: sei.id,
          contract: marketAddress,
          publisher: address,
          contentHash: paid.contentHash,
          chapterIndex: chainChapterIndex,
        }));
      }

      const placeholderContent = `ar://${"A".repeat(43)}`;
      let manifest: ChapterManifest;
      if (mode === "free") {
        manifest = await buildFreeManifest({
          publisher: address,
          chapterIndex: chainChapterIndex,
          title: effectiveTitle,
          content: placeholderContent,
          prepared: preparedFree!,
          access,
          passwordScope: access === "password" ? passwordScope : undefined,
          comicId: access === "password" && passwordScope === "comic" ? comic.id : undefined,
          chainId: sei.id,
          contract: marketAddress,
          account,
        });
      } else {
        const descriptors = (JSON.parse(agentJson) as unknown[]).map((value) => AgentDescriptorSchema.parse(value));
        for (const descriptor of descriptors) {
          if (!(await verifyAgentDescriptor(descriptor))) throw new Error("Agent descriptor signature invalid");
        }
        const agents = selectedAgents(descriptors);
        if (agents.length === 0 || agents.length > 5) throw new Error("Provide 1–5 agent descriptors.");
        manifest = await buildPaidManifest({
          publisher: address,
          chapterIndex: chainChapterIndex,
          title: effectiveTitle,
          price: parseEther(price).toString(),
          content: placeholderContent,
          prepared: paid!,
          agents,
          chainId: sei.id,
          contract: marketAddress,
          account,
        });
      }

      const contentBytes = mode === "free" ? preparedFree!.ciphertext.length : paid!.ciphertext.length;
      const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest)).length;
      const placeholderTx = arweaveIdToBytes32("A".repeat(43));
      const common = [manifest.chapterId as Hex, BigInt(chainChapterIndex), placeholderTx, manifestHash(manifest)] as const;
      const gasPromise = manifest.type === "motto.chapter.free"
        ? publicClient.estimateContractGas({
            address: marketAddress,
            abi: mottoMarketAbi,
            functionName: "publishFreeChapter",
            args: [...common, manifest.contentHash as Hex],
            account,
          })
        : publicClient.estimateContractGas({
            address: marketAddress,
            abi: mottoMarketAbi,
            functionName: "publishPaidChapter",
            args: [...common, manifest.contentHash as Hex, manifest.plaintextHash as Hex, parseEther(price), manifest.agents.map((agent) => agent.address as `0x${string}`)],
            account,
          });
      const [fees, arBalanceRaw, seiBalance, gas, gasPrice] = await Promise.all([
        quoteArweave([contentBytes, manifestBytes]),
        fetchBalance(arweaveAddress),
        publicClient.getBalance({ address }),
        gasPromise,
        publicClient.getGasPrice(),
      ]);
      const preparedChapterId = mode === "paid" && paid
        ? computeChapterId({
            chainId: sei.id,
            contract: marketAddress,
            publisher: address,
            contentHash: paid.contentHash,
            chapterIndex: chainChapterIndex,
          })
        : undefined;
      setPendingReview({
        input: {
          file,
          title: effectiveTitle,
          chapterIndex: String(chainChapterIndex),
          displayIndex,
          comicId: comic.id,
          revisionOf: revision?.id,
          preparedFree,
          access,
          passwordScope: access === "password" ? passwordScope : undefined,
          mode,
          price,
          agentJson,
          prepared: mode === "paid" ? paid : undefined,
          preparedChapterId,
        },
        contentBytes,
        manifestBytes,
        contentFee: fees[0] ?? 0n,
        manifestFee: fees[1] ?? 0n,
        arBalance: BigInt(arBalanceRaw.trim()),
        gas,
        gasPrice,
        seiBalance,
      });
      setStatus("");
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setQuoting(false);
    }
  }

  async function confirmReview() {
    const review = pendingReview;
    if (!review || quoting || publishInFlight.current) return;
    publishInFlight.current = true;
    setQuoting(true);
    setError("");
    try {
      await start(review.input);
      setPendingReview(null);
      clearCompose();
      setView({ kind: "comic", comicId: review.input.comicId ?? "unfiled" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      publishInFlight.current = false;
      setQuoting(false);
    }
  }

  function cancelReview() {
    if (quoting) return;
    setPendingReview(null);
    setStatus("");
  }

  if (view.kind === "comics") {
    const cards = comics.map((comic) => {
      const hidden = new Set(comic.hidden ?? []);
      return { comic, rows: rowsFor(comic.id).filter((row) => !hidden.has(row.key)) };
    });
    const olderAll = rowsFor("unfiled");
    const olderHidden = new Set(unfiledHidden);
    const older = olderAll.filter((row) => !olderHidden.has(row.key));
    return (
      <section className="publisher-view">
        <div className="publisher-bar">
          <h2>Comics</h2>
          <button className="publisher-add" onClick={() => setNewComic(true)}><AtlasIcon name="plus" /> New comic</button>
        </div>

        {newComic ? (
          <div className="publisher-card publisher-new-comic">
            <div className="publisher-card-head"><h3>New comic</h3><button className="publisher-link" onClick={() => setNewComic(false)}>Cancel</button></div>
            <label>Title<input value={comicTitle} onChange={(event) => setComicTitle(event.target.value)} placeholder="Comic title" /></label>
            <label>Description<textarea value={comicDescription} onChange={(event) => setComicDescription(event.target.value)} placeholder="Optional" rows={2} /></label>
            <button className="publisher-add" disabled={!comicTitle.trim()} onClick={createNewComic}>Create comic</button>
          </div>
        ) : null}

        {cards.length === 0 && olderAll.length === 0 ? (
          <div className="publisher-card publisher-empty-state">
            <h3>No comics yet.</h3>
            <p>Use New comic to start your library.</p>
          </div>
        ) : (
          <div className="comic-grid">
            {cards.map(({ comic, rows }) => (
              <button className="comic-card" key={comic.id} onClick={() => setView({ kind: "comic", comicId: comic.id })}>
                <RemoteImage className={`comic-cover ${comic.accent}`} src={coverImage(comic.id, 600, 400)} />
                <span className="comic-card-copy"><strong>{comic.title}</strong><small>{comic.description || "No description"}</small><em>{rows.length} chapter{rows.length === 1 ? "" : "s"}</em></span>
              </button>
            ))}
            {olderAll.length > 0 ? (
              <button className="comic-card" onClick={() => setView({ kind: "comic", comicId: unfiled.id })}>
                <RemoteImage className="comic-cover mint" src={coverImage("older-chapters", 600, 400)} />
                <span className="comic-card-copy"><strong>Older chapters</strong><small>{older.length} active · {olderAll.length} total</small></span>
              </button>
            ) : null}
          </div>
        )}
      </section>
    );
  }

  const comic = comicFor(view.comicId);
  if (!comic) {
    return <div className="publisher-card publisher-empty-state"><p>Comic not found.</p><button className="publisher-link" onClick={() => setView({ kind: "comics" })}>Back to comics</button></div>;
  }

  if (view.kind === "comic") {
    const allRows = rowsFor(comic.id);
    const hidden = new Set(comic.id === "unfiled" ? unfiledHidden : comic.hidden ?? []);
    const activeRows = allRows.filter((row) => !hidden.has(row.key));
    const archivedRows = allRows.filter((row) => hidden.has(row.key));
    const rows = showArchived ? allRows : activeRows;
    return (
      <section className="publisher-view">
        <div className="publisher-bar">
          <button className="publisher-back" onClick={() => setView({ kind: "comics" })}>← Comics</button>
          {comic.id !== "unfiled" ? <button className="publisher-add" onClick={() => openNewChapter(comic)}><AtlasIcon name="plus" /> Add chapter</button> : null}
        </div>
        <div className="comic-hero">
          <RemoteImage className={`comic-cover large ${comic.accent}`} src={coverImage(comic.id)} />
          <div className="comic-hero-copy">
            <p className="publisher-overline">{comic.id === "unfiled" ? "Library" : "Comic"}</p>
            <h2>{comic.title}</h2>
            <p>{comic.description}</p>
            <span>{activeRows.length} chapter{activeRows.length === 1 ? "" : "s"}</span>
          </div>
        </div>
        <div className="comic-chapters-head">
          <h3>Chapters</h3>
          <span>{activeRows.length}{archivedRows.length > 0 ? ` · ${archivedRows.length} archived` : ""}</span>
          {archivedRows.length > 0 ? <button className="publisher-link" onClick={() => setShowArchived((value) => !value)}>{showArchived ? "Hide archived" : "Show archived"}</button> : null}
        </div>
        {catalog.isLoading && allRows.length === 0 ? <NativeLoading compact label="Reading chapters…" /> : null}
        {catalog.error ? <p className="publisher-error">Could not load publisher chapters. <button className="publisher-link" onClick={() => void catalog.refetch()}>Retry</button></p> : null}
        {allRows.length === 0 && !catalog.isLoading && !catalog.error ? <p className="publisher-empty">No chapters in this comic.</p> : null}
        {allRows.length > 0 && rows.length === 0 ? <p className="publisher-empty">All chapters are archived.</p> : null}
        <div className="comic-chapter-list">
          {rows.map((row) => {
            const archived = hidden.has(row.key);
            const state = row.job ? publishStageLabel(row.job.stage) : row.story?.free ? "Free" : row.story ? priceLabel(row.story.price) : "";
            return (
              <button className={`comic-chapter-row ${archived ? "archived" : ""}`} key={row.key} onClick={() => setView({ kind: "chapter", comicId: comic.id, key: row.key })}>
                <span className="comic-chapter-num">{row.index}</span>
                <span className="comic-chapter-copy">
                  <strong>{row.title}</strong>
                  <small>{row.job ? row.job.message : row.story?.free ? "Free chapter" : "Paid chapter"}{row.job?.revisionOf ? " · Revision" : ""}{archived ? " · Archived" : ""}</small>
                </span>
                {row.job?.revisionOf ? <span className="comic-revision-badge">Revision</span> : null}
                <span className={`comic-chapter-state ${row.job?.stage ?? ""}`}>{state}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  if (view.kind === "compose") {
    const reviewArweave = pendingReview ? totalArweave(pendingReview.contentFee, pendingReview.manifestFee) : 0n;
    const reviewSei = pendingReview ? totalSei(pendingReview.gas, pendingReview.gasPrice) : 0n;
    const reviewArOk = pendingReview ? isAffordable(pendingReview.arBalance, reviewArweave) : false;
    const reviewSeiOk = pendingReview ? isAffordable(pendingReview.seiBalance, reviewSei) : false;
    const reviewArAfter = pendingReview ? pendingReview.arBalance - reviewArweave : 0n;
    const reviewSeiAfter = pendingReview ? pendingReview.seiBalance - reviewSei : 0n;
    const signedAmount = (value: bigint, decimals: number) => value < 0n ? `-${formatAmount(-value, decimals)}` : formatAmount(value, decimals);
    const usdContent = pendingReview && prices.data ? usdValue(pendingReview.contentFee, 12, prices.data.ar) : undefined;
    const usdManifest = pendingReview && prices.data ? usdValue(pendingReview.manifestFee, 12, prices.data.ar) : undefined;
    const usdArweave = pendingReview && prices.data ? usdValue(reviewArweave, 12, prices.data.ar) : undefined;
    const usdSei = pendingReview && prices.data ? usdValue(reviewSei, 18, prices.data.sei) : undefined;
    const usdTotal = usdArweave !== undefined && usdSei !== undefined ? usdArweave + usdSei : undefined;
    const usdWallet = pendingReview && prices.data ? usdValue(pendingReview.arBalance, 12, prices.data.ar) + usdValue(pendingReview.seiBalance, 18, prices.data.sei) : undefined;
    const usdAfter = pendingReview && prices.data ? usdValue(reviewArAfter, 12, prices.data.ar) + usdValue(reviewSeiAfter, 18, prices.data.sei) : undefined;
    return (
      <section className="publisher-view">
        <div className="publisher-bar">
          <button className="publisher-back" onClick={() => { clearCompose(); setView({ kind: "comic", comicId: comic.id }); }}>← {comic.title}</button>
        </div>
        {revision ? (
          <div className="publisher-revision-note">
            <span>Revision of Chapter {revision.index}</span>
            <strong>{revision.title}</strong>
            <p>This publishes a new chapter with the same chapter number. Readers see the newest published revision; the original stays on Sei and Arweave.</p>
          </div>
        ) : null}
        <div className="publisher-compose">
          <div className="publisher-card publisher-chapter">
            <div className="publisher-card-head"><h3>{revision ? "New revision" : "New chapter"}</h3><span>{chapterIndex.padStart(2, "0")}</span></div>
            <label className={`publisher-file ${file ? "has-file" : ""}`}>
              <input type="file" onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setPrepared(null);
                setPreparedChapterId(null);
              }} />
              <span className="publisher-file-mark"><AtlasIcon name={file ? "book" : "plus"} /></span>
              <span className="publisher-file-copy">
                <strong>{file?.name ?? "Choose a chapter file"}</strong>
                <small>{file ? `${fileSize(file.size)} · Click to replace` : "Images from one chapter"}</small>
              </span>
            </label>
            <div className="publisher-fields">
              <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={file?.name ?? "Chapter title"} /></label>
              <label>Chapter number<input value={chapterIndex} disabled={Boolean(revision)} title={revision ? "Revisions keep the original chapter number." : undefined} onChange={(event) => {
                setChapterIndex(event.target.value);
                setPrepared(null);
                setPreparedChapterId(null);
              }} inputMode="numeric" /></label>
            </div>
          </div>

          <aside className="publisher-card publisher-side">
            <div className="publisher-card-head"><h3>Publishing</h3></div>
            <div className="publisher-toggle">
              <button className={mode === "free" ? "active" : ""} onClick={() => setMode("free")}>Free</button>
              <button className={mode === "paid" ? "active" : ""} onClick={() => setMode("paid")}>Paid</button>
            </div>
            {mode === "paid" ? (
              <>
                <label>Price in SEI<input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" />{priceInputUsd() ? <small className="publisher-usd">≈ {priceInputUsd()}</small> : null}</label>
                <p className="publisher-mode-copy">Agents are required. Configure them below.</p>
              </>
            ) : (
              <div className="publisher-access">
                <label>Free access<select value={access} onChange={(event) => setAccess(event.target.value as FreeAccess)}>
                  <option value="default">Motto free</option>
                  <option value="password">Password</option>
                </select></label>
                {access === "password" ? (
                  <>
                    <label>Password<input type="password" value={freePassword} onChange={(event) => setFreePassword(event.target.value)} autoComplete="new-password" /></label>
                    {comic.id !== "unfiled" ? (
                      <label className="publisher-check"><input type="checkbox" checked={passwordScope === "comic"} onChange={(event) => setPasswordScope(event.target.checked ? "comic" : "chapter")} /> Use for the whole comic</label>
                    ) : null}
                    <p className="publisher-mode-copy">Readers enter this password. It is never stored on chain.</p>
                  </>
                ) : <p className="publisher-mode-copy">Free to read. Encrypted so raw Arweave scans cannot read it; Motto clients unlock it automatically.</p>}
              </div>
            )}
            <div className="publisher-submit">
              <button className="publisher-publish" disabled={quoting || !arweaveJwk || !file || !address || !walletClient || (mode === "paid" && !agentJson) || (mode === "free" && access === "password" && freePassword.length < 4)} onClick={() => void reviewPublish(comic)}>{quoting ? "Checking cost…" : "Review publish cost"}</button>
              <p>See the Arweave and Sei fees before anything is uploaded.</p>
            </div>
            {lockedQueue ? <p className="publisher-error">Wallet locked. A queued publish is paused; unlock in Wallet to continue.</p> : null}
            {status ? <p className="publisher-status">{status}</p> : null}
            {error ? <p className="publisher-error">{error}</p> : null}
          </aside>
        </div>
        {mode === "paid" ? (
          <details className="publisher-card publisher-agents-wide">
            <summary>Agents <span>{agentJson ? "1 selected" : "Required"}</span></summary>
            <div className="publisher-agents-content">
              <Offers initialChapterId={preparedChapterId ?? ""} onAgents={(agents) => setAgentJson(JSON.stringify(agents))} />
              <label>Agent descriptors<textarea value={agentJson} onChange={(event) => setAgentJson(event.target.value)} placeholder="Paste signed descriptors" rows={4} /></label>
              <button className="publisher-secondary" disabled={!file || !address} onClick={() => void preparePaid()}>Prepare chapter ID</button>
              {preparedChapterId ? <code className="publisher-chapter-id">{preparedChapterId}</code> : null}
            </div>
          </details>
        ) : null}
        {pendingReview ? (
          <div className="pub-overlay" role="dialog" aria-modal="true" aria-labelledby="publish-cost-title">
            <div className="pub-overlay-card publish-review-card">
              <p className="native-kicker">Before you publish</p>
              <h2 id="publish-cost-title">Review network cost</h2>
              <p>Two Arweave writes and one Sei transaction. Nothing is uploaded until you confirm.</p>
              <div className="publish-cost-table">
                <div><span>Arweave content <small>{fileSize(pendingReview.contentBytes)}</small></span><strong>{formatAmount(pendingReview.contentFee, 12)} AR{usdContent !== undefined ? <em>≈ {formatUsd(usdContent)}</em> : null}</strong></div>
                <div><span>Arweave manifest <small>{fileSize(pendingReview.manifestBytes)}</small></span><strong>{formatAmount(pendingReview.manifestFee, 12)} AR{usdManifest !== undefined ? <em>≈ {formatUsd(usdManifest)}</em> : null}</strong></div>
                <div className="total"><span>Arweave total</span><strong>{formatAmount(reviewArweave, 12)} AR{usdArweave !== undefined ? <em>≈ {formatUsd(usdArweave)}</em> : null}</strong></div>
                <div><span>Sei gas <small>{pendingReview.gas.toLocaleString()} gas</small></span><strong>{formatAmount(reviewSei, 18)} SEI{usdSei !== undefined ? <em>≈ {formatUsd(usdSei)}</em> : null}</strong></div>
                {usdTotal !== undefined ? <div className="total"><span>Network total</span><strong>≈ {formatUsd(usdTotal)}</strong></div> : null}
              </div>
              <div className="publish-cost-balance">
                <span>Wallet</span><strong>{formatAmount(pendingReview.arBalance, 12)} AR · {formatAmount(pendingReview.seiBalance, 18)} SEI{usdWallet !== undefined ? <em>≈ {formatUsd(usdWallet)}</em> : null}</strong>
                <span>After</span><strong>{signedAmount(reviewArAfter, 12)} AR · {signedAmount(reviewSeiAfter, 18)} SEI{usdAfter !== undefined ? <em>≈ {formatUsd(usdAfter)}</em> : null}</strong>
              </div>
              <p className="publish-cost-note">Estimated at {formatAmount(pendingReview.gasPrice, 9, 3)} gwei. USD uses CoinGecko spot rates. Arweave fees include the per-transaction minimum; the quote is rechecked when each transaction is signed.</p>
              {!reviewArOk || !reviewSeiOk ? <p className="pub-overlay-warning">Not enough {!reviewArOk ? "AR" : "SEI"} for this publish. Top up the wallet before continuing.</p> : null}
              <div className="pub-overlay-actions">
                <button className="publisher-secondary" disabled={quoting} onClick={cancelReview}>Cancel</button>
                <button className="publisher-publish" disabled={quoting || !reviewArOk || !reviewSeiOk} onClick={() => void confirmReview()}>{quoting ? "Publishing…" : "Confirm & publish"}</button>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  const row = rowsFor(comic.id).find((entry) => entry.key === view.key);
  if (!row) {
    return <div className="publisher-card publisher-empty-state"><p>Chapter not found.</p><button className="publisher-link" onClick={() => setView({ kind: "comic", comicId: comic.id })}>Back to {comic.title}</button></div>;
  }
  const job = row.job;
  const story = row.story;
  const archived = Boolean(story && (comic.id === "unfiled" ? unfiledHidden : comic.hidden ?? []).includes(story.id));
  const active = job ? !["done", "error", "paused"].includes(job.stage) : false;
  const progress = job ? job.stage === "done" ? 100 : Math.max(4, (["queued", "preparing", "uploading-content", "signing", "uploading-manifest", "publishing", "confirming"].indexOf(job.stage) + 1) / 6 * 100) : 0;
  return (
    <section className="publisher-view">
      <div className="publisher-bar">
        <button className="publisher-back" onClick={() => setView({ kind: "comic", comicId: comic.id })}>← {comic.title}</button>
      </div>
      <div className="publisher-card publisher-chapter-detail">
        <p className="publisher-overline">Chapter {row.index}</p>
        <h2>{row.title}</h2>
        {job?.revisionOf ? <div className="publisher-revision-meta"><span>Revision of</span><code>{job.revisionOf}</code></div> : null}
        {job ? (
          <>
            <div className="publisher-detail-state"><span className={`publisher-job-state ${job.stage}`}>{publishStageLabel(job.stage)}</span><span>{job.mode === "free" ? "Free" : jobPriceLabel(job.price)}</span>{archived ? <span className="publisher-archived-chip">Archived</span> : null}</div>
            {active ? <><div className="publisher-progress"><i style={{ width: `${progress}%` }} /></div><p className="publisher-job-warning">Keep Motto open and stay online. This can take a few minutes.</p></> : null}
            <p>{job.message}</p>
            {job.error ? <p className="publisher-error">{job.error}</p> : null}
            {job.chapterId ? <div className="publisher-job-meta"><span>Chapter</span><code>{job.chapterId}</code></div> : null}
            {job.contentTx ? <div className="publisher-job-meta"><span>Content</span><code>{job.contentTx}</code></div> : null}
            {job.manifestTx ? <div className="publisher-job-meta"><span>Manifest</span><code>{job.manifestTx}</code></div> : null}
            {job.txHash ? <div className="publisher-job-meta"><span>Sei tx</span><code>{job.txHash}</code></div> : null}
            {job.stage === "paused" || job.stage === "error" ? (
              <>
                <label className="publisher-job-file">Choose chapter file{job.stage === "paused" ? "" : " (if needed)"}<input type="file" onChange={(event) => setResumeFile(event.target.files?.[0])} /></label>
                <button className="publisher-secondary" disabled={job.stage === "paused" && !resumeFile} onClick={async () => { await resume(job.id, resumeFile); setResumeFile(undefined); }}>Resume publishing</button>
                <button className="publisher-secondary" onClick={async () => { try { await remove(job.id); setView({ kind: "comic", comicId: job.comicId ?? "unfiled" }); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete job."); } }}>Delete stopped job</button>
              </>
            ) : null}
            {job.chapterId ? <button className="publisher-secondary" onClick={() => void navigator.clipboard?.writeText(`motto://chapter/${job.chapterId}`)}>Copy chapter link</button> : null}
          </>
        ) : null}
        {story ? (
          <>
            <div className="publisher-detail-state"><span className="publisher-job-state done">Published</span><span>{story.free ? "Free" : priceLabel(story.price)}</span>{archived ? <span className="publisher-archived-chip">Archived</span> : null}</div>
            <div className="publisher-job-meta"><span>Chapter</span><code>{story.id}</code></div>
            <div className="publisher-detail-actions">
              <button className="publisher-publish" onClick={() => onOpenChapter(story.id)}>Open chapter</button>
              <button className="publisher-secondary" onClick={() => startRevision(comic, story)}>New revision</button>
              <button className="publisher-secondary" onClick={() => void navigator.clipboard?.writeText(`motto://chapter/${story.id}`)}>Copy link</button>
              <button className="publisher-secondary" onClick={() => archiveChapter(comic, story.id, !archived)}>{archived ? "Restore chapter" : "Archive chapter"}</button>
            </div>
            <p className="publisher-archive-note">Archiving only hides this chapter on this device. The Sei and Arweave copies stay available.</p>
          </>
        ) : null}
      </div>
    </section>
  );
}
