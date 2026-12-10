import {
  agentDescriptorHash,
  base64UrlDecode,
  grantInfo,
  keywrapInfo,
  manifestHash,
  openWithPrivateKey,
  packWrappedKey,
  parseManifest,
  sealToPublicKey,
  unpackWrappedKey,
  verifyManifest,
  type AgentDescriptor,
  type HpkeKeyPair,
} from "@motto/protocol";
import { bytesToHex, hexToBytes, type Address, type Hex } from "viem";
import type { AgentConfig } from "./config.js";
import { arweaveId, fetchJson } from "./arweave.js";
import type { ChapterView, Market, PurchaseView } from "./market.js";
import { createTorFetch } from "./tor.js";

const ZERO = `0x${"0".repeat(64)}`;

function log(message: string) {
  process.stdout.write(`${new Date().toISOString()} ${message}\n`);
}

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

export class AgentService {
  private lastBlock = 0n;
  private readonly processed = new Set<string>();
  private readonly recentApplications: number[] = [];

  constructor(
    private readonly config: AgentConfig,
    private readonly market: Market,
    private readonly identity: { pair: HpkeKeyPair; descriptor: AgentDescriptor },
  ) {}

  async initialize() {
    const latest = await this.market.publicClient.getBlockNumber();
    this.lastBlock = this.config.fromBlock !== undefined ? BigInt(this.config.fromBlock) : latest > 50n ? latest - 50n : 0n;
    log(`agent ${this.market.account.address} watching from block ${this.lastBlock}`);
    log(`descriptor ${this.identity.descriptor.address}`);
  }

  async tick() {
    const latest = await this.market.publicClient.getBlockNumber();
    if (latest <= this.lastBlock) return;
    const fromBlock = this.lastBlock + 1n;
    const offerLogs = await this.market.publicClient.getContractEvents({
      address: this.market.address,
      abi: this.market.abi,
      eventName: "AgentOfferOpened",
      fromBlock,
      toBlock: latest,
    });
    for (const entry of offerLogs) {
      if (entry.args.offerId && entry.args.expiresAt) {
        await this.apply(entry.args.offerId, entry.args.expiresAt);
      }
    }

    const purchaseLogs = await this.market.publicClient.getContractEvents({
      address: this.market.address,
      abi: this.market.abi,
      eventName: "Purchased",
      fromBlock,
      toBlock: latest,
    });
    for (const entry of purchaseLogs) {
      if (entry.args.chapterId && entry.args.buyer) {
        await this.release(entry.transactionHash, entry.logIndex, entry.args.chapterId, entry.args.buyer);
      }
    }

    const rewrapLogs = await this.market.publicClient.getContractEvents({
      address: this.market.address,
      abi: this.market.abi,
      eventName: "RewrapRequested",
      fromBlock,
      toBlock: latest,
    });
    for (const entry of rewrapLogs) {
      if (entry.args.chapterId && entry.args.buyer) {
        await this.rewrap(entry.transactionHash, entry.logIndex, entry.args.chapterId, entry.args.buyer);
      }
    }

    this.lastBlock = latest;
  }

  private async apply(offerId: Hex, expiresAt: bigint) {
    if (expiresAt <= BigInt(Math.floor(Date.now() / 1000))) return;
    const now = Date.now();
    while (this.recentApplications.length > 0 && this.recentApplications[0]! < now - 3_600_000) {
      this.recentApplications.shift();
    }
    if (this.recentApplications.length >= this.config.maxOffersPerHour) return;
    const existing = await this.market.publicClient.readContract({
      address: this.market.address,
      abi: this.market.abi,
      functionName: "applications",
      args: [offerId, this.market.account.address],
    });
    if (existing[0] !== ZERO) return;
    const offer = await this.market.publicClient.readContract({
      address: this.market.address,
      abi: this.market.abi,
      functionName: "offers",
      args: [offerId],
    });
    if (!offer[5]) return;
    const chapter = await this.chapter(offer[1]);
    if (chapter.exists) return;
    try {
      const hash = await this.market.walletClient.writeContract({
        address: this.market.address,
        abi: this.market.abi,
        functionName: "applyForAgentOffer",
        args: [
          offerId,
          hashDescriptor(this.identity.descriptor),
          descriptorTxBytes(this.config.descriptorTx),
          this.config.capacityUnits,
        ],
      });
      await this.market.publicClient.waitForTransactionReceipt({ hash });
      this.recentApplications.push(now);
      log(`applied to offer ${offerId}`);
    } catch (error) {
      log(`apply failed ${offerId}: ${(error as Error).message}`);
    }
  }

  private async release(txHash: Hex, logIndex: number, chapterId: Hex, buyer: Address) {
    const key = `release:${txHash}:${logIndex}`;
    if (this.processed.has(key)) return;
    const chapter = await this.chapter(chapterId);
    if (!chapter.exists || !chapter.agents.some((agent) => sameAddress(agent, this.market.account.address))) return;
    const purchase = await this.purchase(chapterId, buyer);
    if (!purchase.exists || purchase.released || purchase.refunded) return;
    try {
      const manifest = await this.manifest(chapterId, chapter);
      if (manifest.type !== "motto.chapter.paid") return;
      const grant = manifest.agents.find((agent) => sameAddress(agent.address, this.market.account.address));
      if (!grant) throw new Error("no key grant for agent");
      const chapterKey = await this.unwrapGrant(grant.keyGrant, chapterId);
      const info = keywrapInfo({
        chainId: this.config.chainId,
        contract: this.market.address,
        chapterId,
        buyer,
        buyerHpkePublicKey: hexToBytes(purchase.buyerHpkePublicKey),
        manifestHash: chapter.manifestHash,
      });
      const sealed = await sealToPublicKey({
        publicKey: hexToBytes(purchase.buyerHpkePublicKey),
        plaintext: chapterKey,
        info,
      });
      const wrapped = bytesToHex(packWrappedKey(sealed.enc, sealed.ciphertext));
      const hash = await this.market.walletClient.writeContract({
        address: this.market.address,
        abi: this.market.abi,
        functionName: "releaseKey",
        args: [chapterId, buyer, purchase.buyerHpkePublicKey, wrapped],
      });
      await this.market.publicClient.waitForTransactionReceipt({ hash });
      this.processed.add(key);
      log(`released ${chapterId} to ${buyer}`);
    } catch (error) {
      log(`release failed ${chapterId}/${buyer}: ${(error as Error).message}`);
    }
  }

  private async rewrap(txHash: Hex, logIndex: number, chapterId: Hex, buyer: Address) {
    const key = `rewrap:${txHash}:${logIndex}`;
    if (this.processed.has(key)) return;
    const chapter = await this.chapter(chapterId);
    if (!chapter.exists || !chapter.agents.some((agent) => sameAddress(agent, this.market.account.address))) return;
    const purchase = await this.purchase(chapterId, buyer);
    if (!purchase.exists || !purchase.rewrapPending || purchase.pendingRewrapKey === ZERO) return;
    try {
      const manifest = await this.manifest(chapterId, chapter);
      if (manifest.type !== "motto.chapter.paid") return;
      const grant = manifest.agents.find((agent) => sameAddress(agent.address, this.market.account.address));
      if (!grant) throw new Error("no key grant for agent");
      const chapterKey = await this.unwrapGrant(grant.keyGrant, chapterId);
      const info = keywrapInfo({
        chainId: this.config.chainId,
        contract: this.market.address,
        chapterId,
        buyer,
        buyerHpkePublicKey: hexToBytes(purchase.pendingRewrapKey),
        manifestHash: chapter.manifestHash,
      });
      const sealed = await sealToPublicKey({
        publicKey: hexToBytes(purchase.pendingRewrapKey),
        plaintext: chapterKey,
        info,
      });
      const wrapped = bytesToHex(packWrappedKey(sealed.enc, sealed.ciphertext));
      const hash = await this.market.walletClient.writeContract({
        address: this.market.address,
        abi: this.market.abi,
        functionName: "fulfillRewrap",
        args: [chapterId, buyer, purchase.pendingRewrapKey, wrapped],
      });
      await this.market.publicClient.waitForTransactionReceipt({ hash });
      this.processed.add(key);
      log(`rewrapped ${chapterId} for ${buyer}`);
    } catch (error) {
      log(`rewrap failed ${chapterId}/${buyer}: ${(error as Error).message}`);
    }
  }

  private async chapter(chapterId: Hex): Promise<ChapterView> {
    return (await this.market.publicClient.readContract({
      address: this.market.address,
      abi: this.market.abi,
      functionName: "getChapter",
      args: [chapterId],
    })) as unknown as ChapterView;
  }

  private async purchase(chapterId: Hex, buyer: Address): Promise<PurchaseView> {
    return (await this.market.publicClient.readContract({
      address: this.market.address,
      abi: this.market.abi,
      functionName: "getPurchase",
      args: [chapterId, buyer],
    })) as unknown as PurchaseView;
  }

  private async manifest(chapterId: Hex, chapter: ChapterView) {
    const raw = await fetchJson(createTorFetch(this.config.proxy), this.config.gateway, arweaveId(chapter.manifestTxId));
    const manifest = parseManifest(raw);
    if (manifest.chapterId !== chapterId) throw new Error("manifest chapter");
    if (!sameAddress(manifest.publisher, chapter.publisher)) throw new Error("manifest publisher");
    if (manifestHash(manifest) !== chapter.manifestHash) throw new Error("manifest hash");
    if (!(await verifyManifest(manifest))) throw new Error("manifest signature");
    return manifest;
  }

  private async unwrapGrant(keyGrant: string, chapterId: Hex): Promise<Uint8Array> {
    const wrapped = unpackWrappedKey(base64UrlDecode(keyGrant));
    return openWithPrivateKey({
      privateKey: this.identity.pair.privateKey,
      enc: wrapped.enc,
      ciphertext: wrapped.ciphertext,
      info: grantInfo({
        chainId: this.config.chainId,
        contract: this.market.address,
        chapterId,
        agent: this.market.account.address,
      }),
    });
  }
}

function hashDescriptor(descriptor: AgentDescriptor): Hex {
  return agentDescriptorHash(descriptor);
}

function descriptorTxBytes(value: string): Hex {
  const bytes = base64UrlDecode(value);
  if (bytes.length !== 32) throw new Error("agent descriptor tx must be 32 bytes");
  return bytesToHex(bytes);
}
