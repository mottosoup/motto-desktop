import { useState } from "react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { buildFreeManifest, manifestHash, mottoMarketAbi, type ChapterManifest } from "@motto/protocol";
import type { JWKInterface } from "arweave";
import type { Hex, LocalAccount, WalletClient } from "viem";
import { arweaveAddress, arweaveIdToBytes32, uploadData } from "./publisher.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";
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
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [published, setPublished] = useState<{ chapterId: Hex; manifestTxId: string } | null>(null);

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

  async function publishFree() {
    setError("");
    setPublished(null);
    if (!hasMarket || !marketAddress) return setError("Set VITE_MOTTO_MARKET_ADDRESS first.");
    if (!jwk || !file || !address || !walletClient || !publicClient) {
      setError("Choose an Arweave key, a file, and connect a Sei wallet.");
      return;
    }
    const index = Number(chapterIndex);
    if (!Number.isSafeInteger(index) || index < 0) return setError("Chapter index must be a non-negative integer.");
    setStatus("Uploading free content to Arweave through Tor…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const contentTx = await uploadData(jwk, bytes);
      setStatus("Building and signing the free manifest…");
      const manifest = await buildFreeManifest({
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
      const manifestTx = await uploadData(jwk, new TextEncoder().encode(JSON.stringify(manifest)));
      setStatus("Publishing the free chapter on Sei…");
      const hash = await walletClient.writeContract({
        address: marketAddress,
        abi: mottoMarketAbi,
        functionName: "publishFreeChapter",
        args: [
          manifest.chapterId as Hex,
          BigInt(index),
          arweaveIdToBytes32(manifestTx),
          manifestHash(manifest as ChapterManifest),
          manifest.contentHash as Hex,
        ],
        chain: sei,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setPublished({ chapterId: manifest.chapterId as Hex, manifestTxId: manifestTx });
      setStatus("Free chapter published.");
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <section className="panel">
      <h2>Publisher</h2>
      <p>
        Upload a free chapter as plaintext to Arweave through Tor, sign its manifest with the connected
        external wallet, then publish it on Sei. Arweave fees are paid by the imported Arweave key.
      </p>
      <label>
        Arweave JWK
        <input type="file" accept="application/json,.json" onChange={(event) => importKey(event.target.files?.[0] ?? null)} />
      </label>
      {arweaveKeyAddress ? <p className="fine">Arweave address {arweaveKeyAddress}</p> : null}
      <label>
        Chapter file
        <input type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <label>
        Title
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={file?.name ?? "Chapter title"} />
      </label>
      <label>
        Chapter index
        <input value={chapterIndex} onChange={(event) => setChapterIndex(event.target.value)} inputMode="numeric" />
      </label>
      <button disabled={!jwk || !file || !address || !walletClient} onClick={publishFree}>
        Publish free chapter
      </button>
      {status ? <p className="status">{status}</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {published ? (
        <div className="update-card">
          <strong>Published</strong>
          <code>motto://chapter/{published.chapterId}/ar://{published.manifestTxId}</code>
        </div>
      ) : null}
      <p className="fine">
        Paid publishing, open agent offers, and automatic key grants are implemented in the protocol and
        agent service; the desktop paid-publisher flow is next.
      </p>
    </section>
  );
}
