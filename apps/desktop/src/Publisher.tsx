import { useEffect, useState } from "react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import {
  AgentDescriptorSchema,
  buildFreeManifest,
  buildPaidManifest,
  computeChapterId,
  manifestHash,
  mottoMarketAbi,
  preparePaidContent,
  selectedAgents,
  type PaidChapterContent,
  verifyAgentDescriptor,
  type ChapterManifest,
} from "@motto/protocol";
import type { JWKInterface } from "arweave";
import { formatEther, parseEther, type Hex, type LocalAccount, type WalletClient } from "viem";
import { arweaveAddress, arweaveIdToBytes32, uploadData } from "./publisher.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";
import { Offers } from "./Offers.js";
import { loadSettings } from "./settings.js";

function signerFor(address: `0x${string}`, walletClient: WalletClient): LocalAccount {
  return {
    address,
    signMessage: (args: Parameters<LocalAccount["signMessage"]>[0]) =>
      walletClient.signMessage({ account: address, message: args.message }),
  } as unknown as LocalAccount;
}

export function Publisher() {
  const { address } = useAccount();
  const { data: walletClient } = useWalletClient();
  const publicClient = usePublicClient();
  const [jwk, setJwk] = useState<JWKInterface | null>(null);
  const [arweaveKeyAddress, setArweaveKeyAddress] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [chapterIndex, setChapterIndex] = useState("1");
  const [mode, setMode] = useState<"free" | "paid">("free");
  const [price, setPrice] = useState("1");
  const [agentJson, setAgentJson] = useState("");
  const [prepared, setPrepared] = useState<PaidChapterContent | null>(null);
  const [preparedContentTx, setPreparedContentTx] = useState("");
  const [preparedChapterId, setPreparedChapterId] = useState<Hex | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [published, setPublished] = useState<{ chapterId: Hex; manifestTxId: string } | null>(null);
  const [stories, setStories] = useState<Array<{ id: Hex; index: number; free: boolean; price: bigint }>>([]);

  useEffect(() => {
    if (!publicClient || !address || !hasMarket || !marketAddress) return;
    const market = marketAddress;
    let active = true;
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
    })().catch(() => undefined);
    return () => { active = false; };
  }, [address, publicClient, published]);

  async function importKey(input: File | null) {
    if (!input) return;
    setError("");
    try {
      const parsed = JSON.parse(await input.text()) as JWKInterface;
      if (parsed.kty !== "RSA") throw new Error("Arweave JWK is not an RSA key");
      setJwk(parsed);
      const address = await arweaveAddress(parsed, loadSettings().gateway);
      setArweaveKeyAddress(address);
    } catch (cause) {
      setJwk(null);
      setArweaveKeyAddress("");
      setError(cause instanceof Error ? cause.message : "Could not read Arweave key");
    }
  }

  async function preparePaid() {
    setError("");
    if (!hasMarket || !marketAddress || !jwk || !file || !address) {
      return setError("Choose an Arweave key, a file, and connect a Sei wallet.");
    }
    const index = Number(chapterIndex);
    if (!Number.isSafeInteger(index) || index < 0) return setError("Chapter index must be a non-negative integer.");
    setStatus("Encrypting and uploading paid content through Tor…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const value = preparePaidContent({
        plaintext: bytes,
        chainId: sei.id,
        contract: marketAddress,
        publisher: address,
        chapterIndex: index,
      });
      const contentTx = await uploadData(jwk, value.ciphertext);
      const chapterId = computeChapterId({
        chainId: sei.id,
        contract: marketAddress,
        publisher: address,
        contentHash: value.contentHash,
        chapterIndex: index,
      });
      setPrepared(value);
      setPreparedContentTx(contentTx);
      setPreparedChapterId(chapterId);
      setStatus(`Paid content prepared. Chapter ID ${chapterId}. Open an offer for it, then load applications.`);
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function publishChapter() {
    setError("");
    setPublished(null);
    if (!hasMarket || !marketAddress) return setError("Set VITE_MOTTO_MARKET_ADDRESS first.");
    if (!jwk || !file || !address || !walletClient || !publicClient) {
      setError("Choose an Arweave key, a file, and connect a Sei wallet.");
      return;
    }
    const index = Number(chapterIndex);
    if (!Number.isSafeInteger(index) || index < 0) return setError("Chapter index must be a non-negative integer.");
    setStatus("Uploading content to Arweave through Tor…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let manifest: ChapterManifest;
      let manifestTx: string;
      if (mode === "free") {
        const contentTx = await uploadData(jwk, bytes);
        setStatus("Building and signing the free manifest…");
        manifest = await buildFreeManifest({
          publisher: address,
          chapterIndex: index,
          title: title || file.name,
          content: `ar://${contentTx}`,
          plaintext: bytes,
          chainId: sei.id,
          contract: marketAddress,
          account: signerFor(address, walletClient),
        });
        setStatus("Uploading the signed manifest to Arweave…");
        manifestTx = await uploadData(jwk, new TextEncoder().encode(JSON.stringify(manifest)));
      } else {
        const descriptors = (JSON.parse(agentJson) as unknown[]).map((value) =>
          AgentDescriptorSchema.parse(value),
        );
        for (const descriptor of descriptors) {
          if (!(await verifyAgentDescriptor(descriptor))) throw new Error("Agent descriptor signature invalid");
        }
        const agents = selectedAgents(descriptors);
        if (agents.length === 0 || agents.length > 5) throw new Error("Provide 1–5 agent descriptors.");
        const prepared = preparePaidContent({
          plaintext: bytes,
          chainId: sei.id,
          contract: marketAddress,
          publisher: address,
          chapterIndex: index,
        });
        const contentTx = await uploadData(jwk, prepared.ciphertext);
        setStatus("Building and signing the paid manifest…");
        manifest = await buildPaidManifest({
          publisher: address,
          chapterIndex: index,
          title: title || file.name,
          price: parseEther(price).toString(),
          content: `ar://${contentTx}`,
          prepared,
          agents,
          chainId: sei.id,
          contract: marketAddress,
          account: signerFor(address, walletClient),
        });
        setStatus("Uploading the signed manifest to Arweave…");
        manifestTx = await uploadData(jwk, new TextEncoder().encode(JSON.stringify(manifest)));
      }
      setStatus("Publishing the chapter on Sei…");
      const common = [
        manifest.chapterId as Hex,
        BigInt(index),
        arweaveIdToBytes32(manifestTx),
        manifestHash(manifest),
      ] as const;
      const hash =
        manifest.type === "motto.chapter.free"
          ? await walletClient.writeContract({
              address: marketAddress,
              abi: mottoMarketAbi,
              functionName: "publishFreeChapter",
              args: [...common, manifest.contentHash as Hex],
              chain: sei,
            })
          : await walletClient.writeContract({
              address: marketAddress,
              abi: mottoMarketAbi,
              functionName: "publishPaidChapter",
              args: [
                ...common,
                manifest.contentHash as Hex,
                manifest.plaintextHash as Hex,
                parseEther(price),
                manifest.agents.map((agent) => agent.address as `0x${string}`),
              ],
              chain: sei,
            });
      await publicClient.waitForTransactionReceipt({ hash });
      setPublished({ chapterId: manifest.chapterId as Hex, manifestTxId: manifestTx });
      setStatus(`${mode === "free" ? "Free" : "Paid"} chapter published.`);
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <section className="pub-studio">
      <div className="pub-studio-head">
        <div>
          <p className="pub-kicker">Publisher</p>
          <h2>Publish a chapter</h2>
          <p>Upload through Tor, sign with your wallet, and publish directly to Sei. No store, team, or approval queue.</p>
        </div>
        <div className="pub-mode">
          <button className={mode === "free" ? "active" : ""} onClick={() => setMode("free")}>Free</button>
          <button className={mode === "paid" ? "active" : ""} onClick={() => setMode("paid")}>Paid</button>
        </div>
      </div>

      <div className="pub-steps">
        <span className="done">1</span><i /><span className={jwk && file ? "done" : "current"}>2</span><i /><span className={preparedChapterId || mode === "free" ? "current" : ""}>3</span>
      </div>

      <div className="pub-stories">
        <div className="pub-stories-head"><h3>Your stories</h3><span>{stories.length} published</span></div>
        {stories.length === 0 ? <p className="fine">No chapters published from this wallet yet.</p> : null}
        {stories.map((story) => (
          <div className="pub-story-row" key={story.id}>
            <span className="pub-story-num">{story.index}</span>
            <div><strong>Chapter {story.index}</strong><small>{story.free ? "Free" : `${formatEther(story.price)} SEI`}</small></div>
            <code>{story.id.slice(0, 10)}…</code>
          </div>
        ))}
      </div>

      <div className="pub-grid">
        <div className="pub-card">
          <h3>Source</h3>
          <label>
            Arweave JWK
            <input type="file" accept="application/json,.json" onChange={(event) => importKey(event.target.files?.[0] ?? null)} />
          </label>
          {arweaveKeyAddress ? <p className="fine">Arweave address {arweaveKeyAddress}</p> : null}
          <label>
            Chapter file
            <input type="file" onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPrepared(null);
              setPreparedContentTx("");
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
              setPreparedContentTx("");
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
              <button className="pub-secondary" disabled={!jwk || !file || !address} onClick={preparePaid}>
                Prepare paid content
              </button>
              {preparedChapterId ? <p className="fine">Chapter ID: <code>{preparedChapterId}</code></p> : null}
            </>
          ) : (
            <p className="fine">The chapter is uploaded as plaintext. No wallet is needed to read it.</p>
          )}
          <button className="pub-primary" disabled={!jwk || !file || !address || !walletClient} onClick={publishChapter}>
            Publish {mode} chapter
          </button>
          {status ? <p className="status">{status}</p> : null}
          {error ? <p className="error">{error}</p> : null}
          {published ? (
            <div className="pub-published">
              <strong>Published</strong>
              <code>motto://chapter/{published.chapterId}/ar://{published.manifestTxId}</code>
              <button className="pub-secondary" onClick={() => void navigator.clipboard?.writeText(`motto://chapter/${published.chapterId}/ar://${published.manifestTxId}`)}>Copy link</button>
            </div>
          ) : null}
        </div>
      </div>

      <p className="pub-foot">
        Paid publishing currently takes signed agent descriptors directly. Open offers and automatic
        portfolio selection are implemented in the protocol and agent service; the full offer UI is next.
      </p>
    </section>

  );
}
