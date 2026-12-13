import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePublicClient } from "wagmi";
import {
  AgentDescriptorSchema,
  buildFreeManifest,
  buildPaidManifest,
  manifestHash,
  mottoMarketAbi,
  preparePaidContent,
  selectedAgents,
  verifyAgentDescriptor,
  type ChapterManifest,
  type FreeAccess,
  type PasswordScope,
  type PaidChapterContent,
  type PreparedFreeContent,
} from "@motto/protocol";
import { parseEther, type Hex, type LocalAccount, type WalletClient } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { arweaveIdToBytes32, uploadData } from "./publisher.js";
import { hasMarket, marketAddress, sei } from "./wallet.js";
import { useNativeWallet } from "./native-wallet.js";
import { addActivity } from "./activity.js";
import { parseChainIndex, parseChapterNumber, parsePaidPrice } from "./publish-validation.js";

const DB_NAME = "motto-publish-jobs";
const STORE = "jobs";

export type PublishStage =
  | "queued"
  | "preparing"
  | "uploading-content"
  | "signing"
  | "uploading-manifest"
  | "publishing"
  | "confirming"
  | "done"
  | "error"
  | "paused";

export type PublishJob = {
  id: string;
  fileName: string;
  title: string;
  chapterIndex: number;
  displayIndex?: number | undefined;
  comicId?: string | undefined;
  revisionOf?: Hex | undefined;
  freeSalt?: string | undefined;
  freeIterations?: number | undefined;
  access?: FreeAccess | undefined;
  passwordScope?: PasswordScope | undefined;
  mode: "free" | "paid";
  price: string;
  agentJson: string;
  stage: PublishStage;
  message: string;
  contentTx?: string | undefined;
  manifestJson?: string | undefined;
  manifestTx?: string | undefined;
  chapterId?: Hex | undefined;
  txHash?: Hex | undefined;
  contentHash?: Hex | undefined;
  plaintextHash?: Hex | undefined;
  error?: string | undefined;
  createdAt: number;
  updatedAt: number;
};

type JobRecord = {
  job: PublishJob;
  file?: Blob | undefined;
  preparedCiphertext?: Blob | undefined;
  preparedKey?: string | undefined;
};

export type StartInput = {
  file: File;
  title: string;
  chapterIndex: string;
  displayIndex?: number | undefined;
  comicId?: string | undefined;
  revisionOf?: Hex | undefined;
  preparedFree?: PreparedFreeContent | undefined;
  access?: FreeAccess | undefined;
  passwordScope?: PasswordScope | undefined;
  mode: "free" | "paid";
  price: string;
  agentJson: string;
  prepared?: PaidChapterContent | undefined;
  preparedChapterId?: Hex | undefined;
};

type PublishJobs = {
  jobs: PublishJob[];
  overlayJob: PublishJob | undefined;
  overlayOpen: boolean;
  dismissOverlay: () => void;
  start: (input: StartInput) => Promise<void>;
  resume: (id: string, file?: File) => Promise<void>;
  remove: (id: string) => Promise<void>;
  lockedQueue: boolean;
  requestPublisherChapters: () => void;
};

const Context = createContext<PublishJobs | undefined>(undefined);

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadRecords(): Promise<JobRecord[]> {
  const db = await openDb();
  const records = await new Promise<JobRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as JobRecord[]);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return records;
}

async function deleteRecord(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function saveRecord(record: JobRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record, record.job.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function signerFor(address: `0x${string}`, walletClient: WalletClient, account: PrivateKeyAccount): LocalAccount {
  return {
    address,
    signMessage: (args: Parameters<LocalAccount["signMessage"]>[0]) =>
      walletClient.signMessage({ account, message: args.message }),
  } as unknown as LocalAccount;
}

export function publishStageLabel(stage: PublishStage): string {
  const labels: Record<PublishStage, string> = {
    queued: "Queued",
    preparing: "Preparing",
    "uploading-content": "Uploading",
    signing: "Signing",
    "uploading-manifest": "Uploading",
    publishing: "Publishing",
    confirming: "Confirming",
    done: "Published",
    error: "Stopped",
    paused: "Paused",
  };
  return labels[stage];
}

function isActive(stage: PublishStage): boolean {
  return stage !== "done" && stage !== "error" && stage !== "paused";
}

export function PublishJobsProvider({ children }: { children: ReactNode }) {
  const { address, account, walletClient, arweaveJwk } = useNativeWallet();
  const publicClient = usePublicClient();
  const [jobs, setJobs] = useState<PublishJob[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayJobId, setOverlayJobId] = useState<string | undefined>();
  const records = useRef(new Map<string, JobRecord>());
  const running = useRef(new Set<string>());

  const sync = useCallback(() => {
    setJobs(
      [...records.current.values()]
        .map((record) => record.job)
        .sort((a, b) => b.createdAt - a.createdAt),
    );
  }, []);

  useEffect(() => {
    void loadRecords()
      .then((stored) => {
        for (const record of stored) records.current.set(record.job.id, record);
        sync();
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, [sync]);

  const patch = useCallback(
    async (job: PublishJob, patchValue: Partial<PublishJob>, recordPatch?: Partial<JobRecord>): Promise<PublishJob> => {
      const record = records.current.get(job.id);
      if (!record) return job;
      const next = { ...job, ...patchValue, updatedAt: Date.now() };
      const nextRecord = { ...record, ...recordPatch, job: next };
      records.current.set(job.id, nextRecord);
      sync();
      await saveRecord(nextRecord);
      return next;
    },
    [sync],
  );

  const fail = useCallback(
    async (job: PublishJob, cause: unknown): Promise<void> => {
      const message = cause instanceof Error ? cause.message : String(cause);
      await patch(job, { stage: "error", message: "Publishing stopped", error: message });
      setOverlayJobId(job.id);
      setOverlayOpen(true);
    },
    [patch],
  );

  const run = useCallback(
    async (id: string): Promise<void> => {
      if (running.current.has(id)) return;
      const record = records.current.get(id);
      if (!record) return;
      if (!address || !account || !walletClient || !publicClient || !arweaveJwk || !marketAddress || !hasMarket) return;
      running.current.add(id);
      let job = record.job;
      try {
        let prepared: PaidChapterContent | undefined =
          record.preparedCiphertext && record.preparedKey && job.contentHash && job.plaintextHash
            ? {
                ciphertext: new Uint8Array(await record.preparedCiphertext.arrayBuffer()),
                key: base64ToBytes(record.preparedKey),
                contentHash: job.contentHash,
                plaintextHash: job.plaintextHash,
              }
            : undefined;
        let freePrepared: PreparedFreeContent | undefined =
          job.mode === "free" && record.preparedCiphertext && job.contentHash && job.plaintextHash && job.freeSalt && job.freeIterations
            ? {
                ciphertext: new Uint8Array(await record.preparedCiphertext.arrayBuffer()),
                salt: job.freeSalt,
                iterations: job.freeIterations,
                contentHash: job.contentHash,
                plaintextHash: job.plaintextHash,
              }
            : undefined;

        if (!job.manifestJson) {
          if (job.mode === "paid" && !prepared) {
            if (!record.file) {
              await patch(job, { stage: "paused", message: "Choose the chapter file again to continue." });
              return;
            }
            const bytes = new Uint8Array(await record.file.arrayBuffer());
            const value = preparePaidContent({
              plaintext: bytes,
              chainId: sei.id,
              contract: marketAddress,
              publisher: address,
              chapterIndex: job.chapterIndex,
            });
            prepared = value;
            await patch(
              job,
              {
                stage: "preparing",
                message: "Preparing paid content…",
                contentHash: value.contentHash,
                plaintextHash: value.plaintextHash,
                contentTx: undefined,
              },
              {
                preparedCiphertext: new Blob([value.ciphertext as BlobPart]),
                preparedKey: bytesToBase64(value.key),
              },
            );
            job = records.current.get(id)!.job;
          }

          if (!job.contentTx) {
            if (job.mode === "free" && !freePrepared && !record.file) {
              await patch(job, { stage: "paused", message: "Choose the chapter file again to continue." });
              return;
            }
            job = await patch(job, { stage: "uploading-content", message: "Uploading content to Arweave…" });
            const bytes = job.mode === "paid"
              ? prepared!.ciphertext
              : freePrepared?.ciphertext ?? new Uint8Array(await record.file!.arrayBuffer());
            const contentTx = await uploadData(arweaveJwk, bytes);
            job = await patch(job, { contentTx, message: "Content uploaded. Signing the manifest…" });
          }

          job = await patch(job, { stage: "signing", message: "Signing the manifest…" });
          let manifest: ChapterManifest;
          if (job.mode === "free") {
            const bytes = freePrepared ? undefined : record.file ? new Uint8Array(await record.file.arrayBuffer()) : undefined;
            if (!freePrepared && !bytes) {
              await patch(job, { stage: "paused", message: "Choose the chapter file again to continue." });
              return;
            }
            manifest = await buildFreeManifest({
              publisher: address,
              chapterIndex: job.chapterIndex,
              title: job.title,
              content: `ar://${job.contentTx}`,
              ...(freePrepared ? {
                prepared: freePrepared,
                access: job.access,
                passwordScope: job.passwordScope,
                comicId: job.passwordScope === "comic" ? job.comicId : undefined,
              } : { plaintext: bytes! }),
              chainId: sei.id,
              contract: marketAddress,
              account: signerFor(address, walletClient, account),
            });
          } else {
            const descriptors = (JSON.parse(job.agentJson) as unknown[]).map((value) =>
              AgentDescriptorSchema.parse(value),
            );
            for (const descriptor of descriptors) {
              if (!(await verifyAgentDescriptor(descriptor))) throw new Error("Agent descriptor signature invalid");
            }
            const agents = selectedAgents(descriptors);
            if (agents.length === 0 || agents.length > 5) throw new Error("Provide 1–5 agent descriptors.");
            manifest = await buildPaidManifest({
              publisher: address,
              chapterIndex: job.chapterIndex,
              title: job.title,
              price: parseEther(job.price).toString(),
              content: `ar://${job.contentTx}`,
              prepared: prepared!,
              agents,
              chainId: sei.id,
              contract: marketAddress,
              account: signerFor(address, walletClient, account),
            });
          }
          job = await patch(job, {
            manifestJson: JSON.stringify(manifest),
            chapterId: manifest.chapterId as Hex,
            stage: "uploading-manifest",
            message: "Uploading the signed manifest…",
          });
        }

        const manifest = JSON.parse(job.manifestJson!) as ChapterManifest;
        if (!job.manifestTx) {
          job = await patch(job, { stage: "uploading-manifest", message: "Uploading the signed manifest…" });
          const manifestTx = await uploadData(arweaveJwk, new TextEncoder().encode(job.manifestJson));
          job = await patch(job, { manifestTx, stage: "publishing", message: "Publishing the chapter on Sei…" });
        }

        if (!job.txHash) {
          job = await patch(job, { stage: "publishing", message: "Publishing the chapter on Sei…" });
          const common = [
            manifest.chapterId as Hex,
            BigInt(job.chapterIndex),
            arweaveIdToBytes32(job.manifestTx!),
            manifestHash(manifest),
          ] as const;
          const hash =
            manifest.type === "motto.chapter.free"
              ? await walletClient.writeContract({
                  address: marketAddress,
                  abi: mottoMarketAbi,
                  functionName: "publishFreeChapter",
                  args: [...common, manifest.contentHash as Hex],
                  account,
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
                    parseEther(job.price),
                    manifest.agents.map((agent) => agent.address as `0x${string}`),
                  ],
                  account,
                  chain: sei,
                });
          job = await patch(job, { txHash: hash, stage: "confirming", message: "Waiting for Sei confirmation…" });
        }

        job = await patch(job, { stage: "confirming", message: "Waiting for Sei confirmation…" });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: job.txHash! });
        if (receipt.status !== "success") throw new Error("Sei transaction reverted.");
        job = await patch(job, { stage: "done", message: "Chapter published.", error: undefined });
        addActivity({
          id: crypto.randomUUID(),
          title: `${job.mode === "free" ? "Free" : "Paid"} chapter published`,
          asset: "AR",
          amount: "—",
          direction: "out",
          txId: job.manifestTx ?? job.chapterId ?? job.id,
          at: Date.now(),
        });
        const current = records.current.get(id);
        if (current) {
          const finished = { ...current, file: undefined, preparedCiphertext: undefined, preparedKey: undefined, job };
          records.current.set(id, finished);
          await saveRecord(finished);
          sync();
        }
        setOverlayOpen(true);
      } catch (cause) {
        await fail(job, cause);
      } finally {
        running.current.delete(id);
        setJobs((current) => [...current]);
      }
    },
    [account, address, arweaveJwk, fail, patch, publicClient, sync, walletClient],
  );

  useEffect(() => {
    if (!loaded || !address || !account || !walletClient || !publicClient || !arweaveJwk) return;
    if (running.current.size > 0) return;
    const next = jobs.find((job) => isActive(job.stage));
    if (next) void run(next.id);
  }, [account, address, arweaveJwk, jobs, loaded, publicClient, run, walletClient]);

  const start = useCallback(
    async (input: StartInput) => {
      if (!address || !arweaveJwk) throw new Error("Unlock your wallet first.");
      const index = parseChainIndex(input.chapterIndex);
      if (input.displayIndex !== undefined) parseChapterNumber(String(input.displayIndex));
      if (input.mode === "paid") {
        parsePaidPrice(input.price);
        const descriptors = (JSON.parse(input.agentJson) as unknown[]).map((value) => AgentDescriptorSchema.parse(value));
        for (const descriptor of descriptors) {
          if (!(await verifyAgentDescriptor(descriptor))) throw new Error("Agent descriptor signature invalid");
        }
        const agents = selectedAgents(descriptors);
        if (agents.length === 0 || agents.length > 5) throw new Error("Provide 1–5 agent descriptors.");
      }
      const id = crypto.randomUUID();
      const now = Date.now();
      const job: PublishJob = {
        id,
        fileName: input.file.name,
        title: input.title || input.file.name,
        chapterIndex: index,
        displayIndex: input.displayIndex,
        mode: input.mode,
        price: input.price,
        agentJson: input.agentJson,
        comicId: input.comicId,
        revisionOf: input.revisionOf,
        freeSalt: input.preparedFree?.salt,
        freeIterations: input.preparedFree?.iterations,
        access: input.access,
        passwordScope: input.passwordScope,
        stage: "queued",
        message: "Waiting to start…",
        chapterId: input.preparedChapterId,
        contentHash: input.preparedFree?.contentHash ?? input.prepared?.contentHash,
        plaintextHash: input.preparedFree?.plaintextHash ?? input.prepared?.plaintextHash,
        createdAt: now,
        updatedAt: now,
      };
      const record: JobRecord = {
        job,
        file: input.file,
        preparedCiphertext: input.preparedFree
          ? new Blob([input.preparedFree.ciphertext as BlobPart])
          : input.prepared ? new Blob([input.prepared.ciphertext as BlobPart]) : undefined,
        preparedKey: input.prepared ? bytesToBase64(input.prepared.key) : undefined,
      };
      records.current.set(id, record);
      sync();
      await saveRecord(record);
      setOverlayJobId(id);
      setOverlayOpen(true);
    },
    [address, arweaveJwk, sync],
  );

  const resume = useCallback(
    async (id: string, file?: File) => {
      const record = records.current.get(id);
      if (!record) return;
      if (file) record.file = file;
      const job = await patch(record.job, { stage: "queued", message: "Resuming publication…", error: undefined });
      setOverlayJobId(id);
      setOverlayOpen(true);
      void job;
    },
    [patch],
  );

  const remove = useCallback(
    async (id: string) => {
      const record = records.current.get(id);
      if (!record) return;
      if (isActive(record.job.stage)) throw new Error("Wait for this job to stop before deleting it.");
      await deleteRecord(id);
      records.current.delete(id);
      setJobs((current) => current.filter((job) => job.id !== id));
      if (overlayJobId === id) setOverlayOpen(false);
    },
    [overlayJobId],
  );

  const requestPublisherChapters = useCallback(() => {
    sessionStorage.setItem("motto.publisher.view", "chapters");
    window.dispatchEvent(new Event("motto:show-publisher"));
    setOverlayOpen(false);
  }, []);

  const fallbackOverlay = jobs.find((job) => isActive(job.stage) && job.stage !== "queued") ?? jobs.find((job) => isActive(job.stage)) ?? jobs.find((job) => job.stage === "error" || job.stage === "done");
  const value: PublishJobs = {
    jobs,
    overlayJob: jobs.find((job) => job.id === overlayJobId) ?? fallbackOverlay,
    overlayOpen,
    dismissOverlay: () => setOverlayOpen(false),
    start,
    resume,
    remove,
    lockedQueue: jobs.some((job) => job.stage === "queued") && !arweaveJwk,
    requestPublisherChapters,
  };

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePublishJobs(): PublishJobs {
  const value = useContext(Context);
  if (!value) throw new Error("usePublishJobs must be used inside PublishJobsProvider");
  return value;
}
