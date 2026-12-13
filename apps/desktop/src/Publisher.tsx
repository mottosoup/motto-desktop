import { useEffect, useRef, useState } from "react";
import { usePublicClient } from "wagmi";
import {
  computeChapterId,
  mottoMarketAbi,
  preparePaidContent,
  type PaidChapterContent,
} from "@motto/protocol";
import type { Hex } from "viem";
import { AtlasIcon } from "./AtlasIcon.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";
import { Offers } from "./Offers.js";
import { useNativeWallet } from "./native-wallet.js";
import { usePublishJobs } from "./publish-jobs.js";
import { PublisherJobs } from "./PublisherJobs.js";

function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function Publisher() {
  const { address, walletClient, arweaveJwk } = useNativeWallet();
  const { jobs, start } = usePublishJobs();
  const publicClient = usePublicClient();
  const [view, setView] = useState<"compose" | "chapters">("compose");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [chapterIndex, setChapterIndex] = useState("1");
  const [mode, setMode] = useState<"free" | "paid">("free");
  const [price, setPrice] = useState("1");
  const [agentJson, setAgentJson] = useState("");
  const [prepared, setPrepared] = useState<PaidChapterContent | null>(null);
  const [preparedChapterId, setPreparedChapterId] = useState<Hex | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [stories, setStories] = useState<Array<{ id: Hex; index: number; free: boolean; price: bigint }>>([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const initialJobView = useRef(false);
  const completed = jobs.filter((job) => job.stage === "done").length;

  useEffect(() => {
    if (!initialJobView.current && jobs.length > 0) {
      initialJobView.current = true;
      if (jobs.some((job) => !["done", "error"].includes(job.stage))) setView("chapters");
    }
  }, [jobs]);

  useEffect(() => {
    if (sessionStorage.getItem("motto.publisher.view") === "chapters") {
      setView("chapters");
      sessionStorage.removeItem("motto.publisher.view");
    }
    const showChapters = () => setView("chapters");
    window.addEventListener("motto:show-publisher", showChapters);
    return () => window.removeEventListener("motto:show-publisher", showChapters);
  }, []);

  useEffect(() => {
    if (!publicClient || !address || !hasMarket || !marketAddress) {
      setStoriesLoading(false);
      return;
    }
    const market = marketAddress;
    let active = true;
    setStoriesLoading(true);
    void (async () => {
      const ids = (await publicClient.readContract({
        address: market,
        abi: mottoMarketAbi,
        functionName: "getPublisherChapters",
        args: [address],
      })) as readonly Hex[];
      const rows = await Promise.all(
        ids.map(async (id) => {
          const chapter = (await publicClient.readContract({
            address: market,
            abi: mottoMarketAbi,
            functionName: "getChapter",
            args: [id],
          })) as { chapterIndex: bigint; free: boolean; price: bigint; exists: boolean };
          return chapter.exists ? { id, index: Number(chapter.chapterIndex), free: chapter.free, price: chapter.price } : undefined;
        }),
      );
      if (active) setStories(rows.filter((row): row is NonNullable<typeof row> => Boolean(row)).sort((a, b) => a.index - b.index));
    })().catch(() => undefined).finally(() => { if (active) setStoriesLoading(false); });
    return () => { active = false; };
  }, [address, publicClient, completed]);

  async function preparePaid() {
    setError("");
    if (!file || !address || !marketAddress) return setError("Choose a chapter file and unlock your wallet.");
    const index = Number(chapterIndex);
    if (!Number.isSafeInteger(index) || index < 0) return setError("Chapter number must be a non-negative integer.");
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

  async function publish() {
    setError("");
    if (!hasMarket || !marketAddress) return setError("Market address is not configured.");
    if (!file || !arweaveJwk || !address || !walletClient) return setError("Unlock your wallet and choose a chapter file.");
    try {
      await start({
        file,
        title,
        chapterIndex,
        mode,
        price,
        agentJson,
        prepared: mode === "paid" ? prepared ?? undefined : undefined,
        preparedChapterId: mode === "paid" ? preparedChapterId ?? undefined : undefined,
      });
      setFile(null);
      setTitle("");
      setPrepared(null);
      setPreparedChapterId(null);
      setAgentJson("");
      setStatus("");
      setView("chapters");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <section className="publisher-view">
      <div className="publisher-bar">
        <div className="publisher-bar-copy">
          {view === "compose" ? <span>Upload the pages, then choose how the chapter is sold.</span> : <h2>Chapters</h2>}
        </div>
        {view === "compose" ? (
          <button className="publisher-link" onClick={() => setView("chapters")}>Chapters {jobs.length > 0 ? `(${jobs.length})` : ""} <span>→</span></button>
        ) : (
          <button className="publisher-add" onClick={() => { setError(""); setView("compose"); }}><AtlasIcon name="plus" /> Add chapter</button>
        )}
      </div>

      {view === "chapters" ? (
        <PublisherJobs stories={stories} storiesLoading={storiesLoading} />
      ) : (
        <div className="publisher-compose">
          <div className="publisher-card publisher-chapter">
            <div className="publisher-card-head"><h3>Chapter</h3><span>{chapterIndex.padStart(2, "0")}</span></div>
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
              <label>Chapter number<input value={chapterIndex} onChange={(event) => {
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
                <label>Price in SEI<input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" /></label>
                <p className="publisher-mode-copy">Agents are required. Configure them below.</p>
              </>
            ) : (
              <p className="publisher-mode-copy">Anyone can read this chapter.</p>
            )}

            <div className="publisher-submit">
              <button className="publisher-publish" disabled={!arweaveJwk || !file || !address || !walletClient || (mode === "paid" && !agentJson)} onClick={() => void publish()}>Publish chapter</button>
              <p>Keep Motto open while publishing. This can take a few minutes.</p>
            </div>
            {status ? <p className="publisher-status">{status}</p> : null}
            {error ? <p className="publisher-error">{error}</p> : null}
          </aside>
        </div>
      )}

      {view === "compose" && mode === "paid" ? (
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
    </section>
  );
}
