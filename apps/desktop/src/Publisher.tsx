import { useEffect, useRef, useState } from "react";
import { usePublicClient } from "wagmi";
import {
  computeChapterId,
  mottoMarketAbi,
  preparePaidContent,
  type PaidChapterContent,
} from "@motto/protocol";
import type { Hex } from "viem";
import { hasMarket, marketAddress, sei } from "./wallet.js";
import { Offers } from "./Offers.js";
import { useNativeWallet } from "./native-wallet.js";
import { usePublishJobs } from "./publish-jobs.js";
import { PublisherJobs } from "./PublisherJobs.js";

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
  const initialJobView = useRef(false);
  const [stories, setStories] = useState<Array<{ id: Hex; index: number; free: boolean; price: bigint }>>([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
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
    if (!Number.isSafeInteger(index) || index < 0) return setError("Chapter index must be a non-negative integer.");
    setStatus("Preparing chapter ID…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const value = preparePaidContent({
        plaintext: bytes,
        chainId: sei.id,
        contract: marketAddress!,
        publisher: address,
        chapterIndex: index,
      });
      setPrepared(value);
      setPreparedChapterId(computeChapterId({
        chainId: sei.id,
        contract: marketAddress!,
        publisher: address,
        contentHash: value.contentHash,
        chapterIndex: index,
      }));
      setStatus("Chapter ID ready. You can open an offer or publish.");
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
    <section className="pub-studio">
      <div className="pub-studio-head">
        <div>
          <p className="pub-kicker">Publisher</p>
          <h2>{view === "chapters" ? "Your chapters" : "Publish a chapter"}</h2>
          <p>{view === "chapters" ? "Publishing progress is saved on this device." : "Choose a chapter file and publish."}</p>
        </div>
        {view === "chapters" ? (
          <button className="pub-secondary" onClick={() => setView("compose")}>Add another chapter</button>
        ) : (
          <div className="pub-mode">
            <button className={mode === "free" ? "active" : ""} onClick={() => setMode("free")}>Free</button>
            <button className={mode === "paid" ? "active" : ""} onClick={() => setMode("paid")}>Paid</button>
          </div>
        )}
      </div>

      {view === "chapters" ? (
        <PublisherJobs stories={stories} storiesLoading={storiesLoading} />
      ) : (
        <>
          <div className="pub-steps">
            <span className="done">1</span><i /><span className={arweaveJwk && file ? "done" : "current"}>2</span><i /><span className={preparedChapterId || mode === "free" ? "current" : ""}>3</span>
          </div>

          <div className="pub-grid">
            <div className="pub-card">
              <h3>Source</h3>
              {!arweaveJwk ? <p className="fine">Unlock your wallet to use its Arweave key.</p> : null}
              <label>
                Chapter file
                <input type="file" onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setPrepared(null);
                  setPreparedChapterId(null);
                }} />
              </label>
              <label>
                Title
                <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={file?.name ?? "Chapter title"} />
              </label>
              <label>
                Chapter index
                <input value={chapterIndex} onChange={(event) => {
                  setChapterIndex(event.target.value);
                  setPrepared(null);
                  setPreparedChapterId(null);
                }} inputMode="numeric" />
              </label>
            </div>

            <div className="pub-card">
              <h3>{mode === "free" ? "Free chapter" : "Paid chapter"}</h3>
              {mode === "paid" ? (
                <>
                  <Offers initialChapterId={preparedChapterId ?? ""} onAgents={(agents) => setAgentJson(JSON.stringify(agents))} />
                  <label>
                    Price in SEI
                    <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" />
                  </label>
                  <label>
                    Agent descriptors
                    <textarea
                      value={agentJson}
                      onChange={(event) => setAgentJson(event.target.value)}
                      placeholder='[{"version":1,"type":"motto.agent",...}]'
                      rows={5}
                    />
                  </label>
                  <button className="pub-secondary" disabled={!file || !address} onClick={preparePaid}>
                    Prepare chapter ID
                  </button>
                  {preparedChapterId ? <p className="fine">Chapter ID: <code>{preparedChapterId}</code></p> : null}
                </>
              ) : null}
              <button className="pub-primary" disabled={!arweaveJwk || !file || !address || !walletClient} onClick={publish}>
                Publish {mode} chapter
              </button>
              {status ? <p className="status">{status}</p> : null}
              {error ? <p className="error">{error}</p> : null}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
