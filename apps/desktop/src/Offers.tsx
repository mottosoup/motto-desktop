import { useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import {
  AgentDescriptorSchema,
  agentDescriptorHash,
  mottoMarketAbi,
  randomBytes,
  selectAgentPortfolio,
  verifyAgentDescriptor,
  formatUsd,
  usdValue,
  type AgentDescriptor,
} from "@motto/protocol";
import { bytesToHex, parseEther, type Hex } from "viem";
import { arweaveIdFromBytes32, fetchJson } from "./arweave.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";
import { useNativeWallet } from "./native-wallet.js";
import { ActionOverlay } from "./ActionOverlay.js";
import { useUsdPrices } from "./prices.js";

type Application = {
  agent: `0x${string}`;
  descriptor: AgentDescriptor;
  capacityUnits: number;
};

export function Offers({ onAgents, initialChapterId }: { onAgents: (agents: AgentDescriptor[]) => void; initialChapterId?: string }) {
  const { address, account, walletClient } = useNativeWallet();
  const prices = useUsdPrices();
  const publicClient = usePublicClient();
  const [chapterId, setChapterId] = useState(initialChapterId ?? "");
  const [price, setPrice] = useState("1");
  const [slots, setSlots] = useState("5");

  function offerPriceUsd(): string | undefined {
    if (!prices.data || !price) return undefined;
    try {
      return formatUsd(usdValue(parseEther(price), 18, prices.data.sei));
    } catch {
      return undefined;
    }
  }
  const [minutes, setMinutes] = useState("60");
  const [offerId, setOfferId] = useState<Hex | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (initialChapterId) setChapterId(initialChapterId);
  }, [initialChapterId]);

  async function openOffer() {
    setError("");
    setStatus("");
    if (!hasMarket || !marketAddress) return setError("Set VITE_MOTTO_MARKET_ADDRESS first.");
    if (!address || !account || !walletClient || !publicClient) return setError("Unlock your wallet first.");
    if (!/^0x[0-9a-fA-F]{64}$/.test(chapterId)) return setError("Chapter ID must be 32 bytes.");
    const slotCount = Number(slots);
    if (!Number.isInteger(slotCount) || slotCount < 1 || slotCount > 10) return setError("Slots must be 1–10.");
    const expiry = BigInt(Math.floor(Date.now() / 1000) + Number(minutes) * 60);
    const id = bytesToHex(randomBytes(32));
    setStatus("Opening agent offer…");
    setBusy("Opening agent offer…");
    try {
      const hash = await walletClient.writeContract({
        address: marketAddress,
        abi: mottoMarketAbi,
        functionName: "openAgentOffer",
        args: [id, chapterId as Hex, parseEther(price), slotCount, expiry],
        account,
        chain: sei,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setOfferId(id);
      setApplications([]);
      setStatus(`Offer ${id} opened. Agents can apply until ${new Date(Number(expiry) * 1000).toLocaleString()}.`);
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy("");
    }
  }

  async function loadApplications() {
    setError("");
    if (!offerId || !publicClient) return;
    setStatus("Loading applications…");
    setBusy("Loading applications…");
    try {
      const latest = await publicClient.getBlockNumber();
      const logs = await publicClient.getContractEvents({
        address: marketAddress!,
        abi: mottoMarketAbi,
        eventName: "AgentApplied",
        args: { offerId },
        fromBlock: latest > 100_000n ? latest - 100_000n : 0n,
        toBlock: latest,
      });
      const seen = new Set<string>();
      const loaded: Application[] = [];
      for (const log of logs) {
        const agent = log.args.agent;
        if (!agent || seen.has(agent.toLowerCase())) continue;
        seen.add(agent.toLowerCase());
        const descriptorTxId = log.args.agentDescriptorTxId;
        const descriptorHash = log.args.agentDescriptorHash;
        if (!descriptorTxId || !descriptorHash) continue;
        const raw = await fetchJson<unknown>(arweaveIdFromBytes32(descriptorTxId));
        const descriptor = AgentDescriptorSchema.parse(raw);
        if (descriptor.address.toLowerCase() !== agent.toLowerCase()) throw new Error("descriptor address mismatch");
        if (!(await verifyAgentDescriptor(descriptor))) throw new Error("descriptor signature mismatch");
        if (agentDescriptorHash(descriptor) !== descriptorHash) throw new Error("descriptor hash mismatch");
        loaded.push({
          agent,
          descriptor,
          capacityUnits: Number(log.args.capacityUnits ?? 0),
        });
      }
      setApplications(loaded);
      setStatus(`${loaded.length} valid application(s).`);
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy("");
    }
  }

  async function useApplications() {
    if (!publicClient) return;
    setStatus("Scoring applications…");
    setBusy("Scoring applications…");
    try {
      const latest = await publicClient.getBlockNumber();
      const fromBlock = latest > 100_000n ? latest - 100_000n : 0n;
      const signals = await Promise.all(
        applications.map(async (application) => {
          const releases = await publicClient.getContractEvents({
            address: marketAddress!,
            abi: mottoMarketAbi,
            eventName: "KeyReleased",
            args: { agent: application.agent },
            fromBlock,
            toBlock: latest,
          });
          return {
            id: application.agent,
            releases: releases.length,
            failures: 0,
            offers: 1,
            applications: 1,
            selections: 0,
            rewraps: 0,
            rewrapFailures: 0,
            latencySamplesMs: [],
            availability: application.descriptor.availability,
            distinctPublishers: 1,
          };
        }),
      );
      const portfolio = selectAgentPortfolio({
        agents: signals,
        preferredAgents: Math.min(Number(slots), applications.length),
      });
      const selected = portfolio.agents
        .map((estimate) => applications.find((application) => application.agent === estimate.id))
        .filter((application): application is Application => Boolean(application));
      onAgents(selected.map((application) => application.descriptor));
      setStatus(
        `Selected ${selected.length} agent(s), predicted ${(portfolio.expectedCoverage * 100).toFixed(1)}% weekly availability.`,
      );
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="panel">
      <h2>Agent offer</h2>
      <p>Open an offer, then load verified applications.</p>
      <label>
        Chapter ID
        <input value={chapterId} onChange={(event) => setChapterId(event.target.value)} placeholder="0x…" />
      </label>
      <label>
        Price in SEI
        <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" />
        {offerPriceUsd() ? <small className="publisher-usd">≈ {offerPriceUsd()}</small> : null}
      </label>
      <div className="actions">
        <label>
          Slots
          <input value={slots} onChange={(event) => setSlots(event.target.value)} inputMode="numeric" />
        </label>
        <label>
          Expiry minutes
          <input value={minutes} onChange={(event) => setMinutes(event.target.value)} inputMode="numeric" />
        </label>
      </div>
      <button disabled={!address || !walletClient} onClick={openOffer}>Open offer</button>
      {offerId ? (
        <div className="update-card">
          <code>{offerId}</code>
          <button onClick={loadApplications}>Load applications</button>
          <button disabled={applications.length === 0} onClick={useApplications}>
            Use verified applications
          </button>
        </div>
      ) : null}
      {applications.map((application) => (
        <div className="application" key={application.agent}>
          <strong>{application.agent}</strong>
          <span>capacity {application.capacityUnits}</span>
        </div>
      ))}
      {status ? <p className="status">{status}</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {busy ? <ActionOverlay title="Agent offer" message={busy} /> : null}
    </section>
  );
}
