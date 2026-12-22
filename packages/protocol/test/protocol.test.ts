import { describe, expect, it } from "vitest";
import {
  DEFAULT_FREE_PASSWORD,
  buildFreeManifest,
  buildPaidManifest,
  computeChapterId,
  contentAd,
  decryptContent,
  decryptFreeContent,
  prepareFreeContent,
  preparePaidContent,
  encryptContent,
  formatUsd,
  generateHpkeKeyPair,
  grantInfo,
  isLowOrderX25519,
  keywrapInfo,
  manifestHash,
  openWithPrivateKey,
  packWrappedKey,
  randomChapterKey,
  sealToPublicKey,
  signManifest,
  usdValue,
  unpackWrappedKey,
  verifyManifest,
  type PaidManifestPayload,
} from "../src/index.js";
import { base64UrlEncode, concatBytes, randomBytes } from "../src/encoding.js";
import {
  encodeAbiParameters,
  encodeEventTopics,
  hexToBytes,
  keccak256,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { agentDescriptorHash, signAgentDescriptor, verifyAgentDescriptor } from "../src/agent.js";

const account = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);
const contract = "0x0000000000000000000000000000000000000001" as const;
const chapterId = computeChapterId({
  chainId: 1328,
  contract,
  publisher: account.address,
  contentHash: keccak256(stringToHex("content")),
  chapterIndex: 1,
});
const manifestHashValue = keccak256(stringToHex("manifest"));

describe("chapter ids", () => {
  it("is deterministic and chain-bound", () => {
    const first = computeChapterId({
      chainId: 1328,
      contract,
      publisher: account.address,
      contentHash: keccak256(stringToHex("content")),
      chapterIndex: 1,
    });
    const second = computeChapterId({
      chainId: 1329,
      contract,
      publisher: account.address,
      contentHash: keccak256(stringToHex("content")),
      chapterIndex: 1,
    });
    expect(first).toBe(chapterId);
    expect(second).not.toBe(chapterId);
  });
});

describe("HPKE", () => {
  it("wraps and unwraps a chapter key", async () => {
    const recipient = await generateHpkeKeyPair();
    const chapterKey = randomChapterKey();
    const info = keywrapInfo({
      chainId: 1328,
      contract,
      chapterId,
      buyer: account.address,
      buyerHpkePublicKey: recipient.publicKey,
      manifestHash: manifestHashValue,
    });
    const sealed = await sealToPublicKey({
      publicKey: recipient.publicKey,
      plaintext: chapterKey,
      info,
    });
    const wrapped = packWrappedKey(sealed.enc, sealed.ciphertext);
    const unpacked = unpackWrappedKey(wrapped);
    const opened = await openWithPrivateKey({
      privateKey: recipient.privateKey,
      enc: unpacked.enc,
      ciphertext: unpacked.ciphertext,
      info,
    });
    expect(opened).toEqual(chapterKey);
  });

  it("rejects low-order public keys", async () => {
    const lowOrder = hexToBytes(
      "0xecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    );
    expect(isLowOrderX25519(lowOrder)).toBe(true);
    await expect(
      sealToPublicKey({
        publicKey: lowOrder,
        plaintext: randomChapterKey(),
        info: new Uint8Array(),
      }),
    ).rejects.toThrow("low-order");
  });

  it("binds content associated data", () => {
    const key = randomChapterKey();
    const ad = contentAd({
      chainId: 1328,
      contract,
      publisher: account.address,
      chapterIndex: 1,
      plaintextHash: keccak256(stringToHex("plaintext")),
    });
    const ciphertext = encryptContent({
      plaintext: new TextEncoder().encode("chapter"),
      key,
      ad,
    });
    expect(new TextDecoder().decode(decryptContent({ ciphertext, key, ad }))).toBe("chapter");
    expect(() =>
      decryptContent({
        ciphertext,
        key,
        ad: contentAd({
          chainId: 1328,
          contract,
          publisher: account.address,
          chapterIndex: 2,
          plaintextHash: keccak256(stringToHex("plaintext")),
        }),
      }),
    ).toThrow();
  });
});

describe("encrypted free chapters", () => {
  it("round-trips generated passwords and signs encryption metadata", async () => {
    const plaintext = new TextEncoder().encode("free chapter");
    const prepared = prepareFreeContent({
      plaintext,
      password: DEFAULT_FREE_PASSWORD,
      chainId: 1328,
      contract,
      publisher: account.address,
      chapterIndex: 1,
    });
    const decrypted = decryptFreeContent({
      ciphertext: prepared.ciphertext,
      password: DEFAULT_FREE_PASSWORD,
      salt: prepared.salt,
      iterations: prepared.iterations,
      plaintextHash: prepared.plaintextHash,
      chainId: 1328,
      contract,
      publisher: account.address,
      chapterIndex: 1,
    });
    expect(new TextDecoder().decode(decrypted)).toBe("free chapter");
    const manifest = await buildFreeManifest({
      publisher: account.address,
      chapterIndex: 1,
      title: "Free chapter",
      content: "ar://ciphertext",
      prepared,
      access: "password",
      passwordScope: "chapter",
      chainId: 1328,
      contract,
      account,
    });
    expect(manifest.type).toBe("motto.chapter.free");
    if (manifest.type !== "motto.chapter.free") throw new Error("expected free manifest");
    expect(manifest.encryption).toBe("xchacha20poly1305");
    expect(manifest.access).toBe("password");
    expect(manifest.plaintextHash).toBe(prepared.plaintextHash);
    expect(manifest.contentHash).toBe(prepared.contentHash);
    expect(await verifyManifest(manifest)).toBe(true);
  });

  it("changes the ciphertext hash for identical revisions", () => {
    const plaintext = new TextEncoder().encode("same pages");
    const input = {
      plaintext,
      password: DEFAULT_FREE_PASSWORD,
      chainId: 1328,
      contract,
      publisher: account.address,
      chapterIndex: 1,
    };
    const first = prepareFreeContent(input);
    const second = prepareFreeContent(input);
    expect(first.plaintextHash).toBe(second.plaintextHash);
    expect(first.contentHash).not.toBe(second.contentHash);
    expect(first.salt).not.toBe(second.salt);
  });
});

describe("manifests", () => {
  const payload: PaidManifestPayload = {
    version: 1,
    type: "motto.chapter.paid",
    publisher: account.address,
    chapterId,
    chapterIndex: 1,
    title: "Chapter 1",
    price: "1000",
    content: "ar://content",
    contentHash: keccak256(stringToHex("content")),
    plaintextHash: keccak256(stringToHex("plaintext")),
    agents: [
      {
        address: "0x0000000000000000000000000000000000000002",
        hpkePublicKey: base64UrlEncode(concatBytes(randomBytes(32))),
        keyGrant: base64UrlEncode(concatBytes(randomBytes(32), randomBytes(48))),
      },
    ],
  };

  it("signs and verifies canonical payloads", async () => {
    const signed = await signManifest(account, payload);
    expect(await verifyManifest(signed)).toBe(true);
    expect(manifestHash(signed)).toBe(manifestHash(payload));
    const tampered = { ...signed, title: "Tampered" };
    expect(await verifyManifest(tampered)).toBe(false);
  });

  it("computes a grant context", () => {
    const info = grantInfo({
      chainId: 1328,
      contract,
      chapterId,
      agent: "0x0000000000000000000000000000000000000002",
    });
    expect(info.length).toBeGreaterThan(0);
  });
});

import { selectAgentPortfolio, wilsonLowerBound } from "../src/reputation.js";

describe("reputation", () => {
  it("uses a conservative lower bound for small samples", () => {
    expect(wilsonLowerBound(1, 1)).toBeLessThan(0.9);
    expect(wilsonLowerBound(100, 100)).toBeGreaterThan(0.9);
    expect(wilsonLowerBound(0, 0)).toBe(0);
  });

  it("selects a default five-agent portfolio across coverage windows", () => {
    const availability = Array.from({ length: 2016 }, (_, index) => index % 2 === 0);
    const agents = Array.from({ length: 6 }, (_, index) => ({
      id: `agent-${index}`,
      releases: 10,
      failures: 1,
      offers: 20,
      applications: 10,
      selections: 5,
      rewraps: 1,
      rewrapFailures: 0,
      latencySamplesMs: [2000, 3000, 4000],
      availability: index % 2 === 0 ? availability : availability.map((value) => !value),
      distinctPublishers: 3,
    }));
    const portfolio = selectAgentPortfolio({ agents });
    expect(portfolio.agents.length).toBe(5);
    expect(portfolio.expectedCoverage).toBeGreaterThan(0.9);
  });
});

import { importHpkeKeyPair, serializeHpkeKeyPair } from "../src/hpke.js";

describe("hpke persistence", () => {
  it("round-trips an agent key pair", async () => {
    const pair = await generateHpkeKeyPair();
    const serialized = await serializeHpkeKeyPair(pair);
    const restored = await importHpkeKeyPair(serialized);
    expect(restored.publicKey).toEqual(pair.publicKey);
    const info = new Uint8Array([1, 2, 3]);
    const sealed = await sealToPublicKey({ publicKey: restored.publicKey, plaintext: new Uint8Array([9, 8]), info });
    const opened = await openWithPrivateKey({
      privateKey: restored.privateKey,
      enc: sealed.enc,
      ciphertext: sealed.ciphertext,
      info,
    });
    expect(Array.from(opened)).toEqual([9, 8]);
  });
});


describe("agent descriptor", () => {
  it("signs and verifies without trusting the hash field", async () => {
    const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
    const descriptor = await signAgentDescriptor(account, {
      version: 1,
      type: "motto.agent",
      address: account.address,
      hpkePublicKey: "A".repeat(43),
      maxChapters: 10,
      maxConcurrentReleases: 2,
      maxOffersPerHour: 5,
      availability: "always",
      updatedAt: 1,
    });
    expect(await verifyAgentDescriptor(descriptor)).toBe(true);
    expect(agentDescriptorHash(descriptor)).toMatch(/^0x[0-9a-f]{64}$/);
  });
});

import { privateKeyToAccount as publisherAccount } from "viem/accounts";

describe("publisher manifests", () => {
  it("builds a signed paid manifest with an agent grant", async () => {
    const account = publisherAccount(`0x${"22".repeat(32)}`);
    const agent = await generateHpkeKeyPair();
    const prepared = preparePaidContent({
      plaintext: new TextEncoder().encode("page"),
      chainId: 1328,
      contract,
      publisher: account.address,
      chapterIndex: 1,
    });
    const manifest = await buildPaidManifest({
      publisher: account.address,
      chapterIndex: 1,
      title: "Chapter",
      price: "100",
      content: "ar://content",
      prepared,
      agents: [{ address: `0x${"33".repeat(20)}`, hpkePublicKey: agent.publicKey }],
      chainId: 1328,
      contract,
      account,
    });
    expect(manifest.type).toBe("motto.chapter.paid");
    expect(await verifyManifest(manifest)).toBe(true);
    expect(manifest.type === "motto.chapter.paid" ? manifest.agents[0]?.keyGrant : "").toBeTruthy();
  });

  it("builds a signed free manifest without agents", async () => {
    const account = publisherAccount(`0x${"44".repeat(32)}`);
    const manifest = await buildFreeManifest({
      publisher: account.address,
      chapterIndex: 2,
      title: "Free",
      content: "ar://free",
      plaintext: new TextEncoder().encode("free"),
      chainId: 1328,
      contract,
      account,
    });
    expect(manifest.type).toBe("motto.chapter.free");
    expect(await verifyManifest(manifest)).toBe(true);
  });
});


describe("USD display", () => {
  it("converts AR and SEI amounts at the supplied spot rate", () => {
    expect(usdValue(1_000_000_000_000_000_000n, 18, 0.03)).toBeCloseTo(0.03, 8);
    expect(usdValue(5_556_000_000_000n, 12, 1.89)).toBeCloseTo(10.50084, 8);
  });

  it("formats cents and tiny gas costs", () => {
    expect(formatUsd(10.50084)).toBe("$10.50");
    expect(formatUsd(0.03)).toBe("$0.03");
    expect(formatUsd(0.000003)).toBe("$0.000003");
    expect(formatUsd(Number.NaN)).toBe("—");
  });
});


import {
  mottoMarketAbi,
  purchaseLogBatches,
  purchaseLogFilter,
  purchaseLogRanges,
  purchasedTopic,
  scanPurchasedLogs,
  syncPurchaseLogs,
  type RawPurchaseLog,
} from "../src/index.js";

describe("purchase log index", () => {
  const buyer = account.address;
  const other = "0x00000000000000000000000000000000000000aa" as const;

  function rawLog(input: {
    chapterId?: Hex;
    buyer?: Address;
    blockNumber?: bigint;
    logIndex?: number;
  } = {}): RawPurchaseLog {
    const topics = encodeEventTopics({
      abi: mottoMarketAbi,
      eventName: "Purchased",
      args: {
        chapterId: input.chapterId ?? chapterId,
        buyer: input.buyer ?? buyer,
      },
    });
    const data = encodeAbiParameters(
      [{ type: "bytes" }, { type: "uint256" }],
      ["0x010203", 100n],
    );
    return {
      topics: topics as RawPurchaseLog["topics"],
      data,
      blockNumber: `0x${(input.blockNumber ?? 1n).toString(16)}`,
      transactionHash: `0x${"ab".repeat(32)}`,
      logIndex: `0x${(input.logIndex ?? 0).toString(16)}`,
    };
  }

  it("chunks ranges and batches them", () => {
    expect(purchaseLogRanges(0n, 4500n)).toEqual([
      { fromBlock: 0n, toBlock: 1999n },
      { fromBlock: 2000n, toBlock: 3999n },
      { fromBlock: 4000n, toBlock: 4500n },
    ]);
    expect(purchaseLogRanges(10n, 9n)).toEqual([]);
    const batches = purchaseLogBatches(0n, 500_000n);
    expect(batches.length).toBe(3);
    expect(batches.map((batch) => batch.length)).toEqual([100, 100, 51]);
    expect(purchaseLogFilter(purchaseLogRanges(0n, 1n)[0]!, contract, buyer)).toMatchObject({
      fromBlock: "0x0",
      toBlock: "0x1",
      address: contract,
      topics: [purchasedTopic, null, expect.any(String)],
    });
  });

  it("decodes only buyer-filtered purchase events", async () => {
    const found: string[] = [];
    for await (const batch of scanPurchasedLogs({
      contract,
      buyer,
      fromBlock: 0n,
      toBlock: 4000n,
      getLogs: async (ranges) => ranges.map((range) => (
        range.fromBlock <= 300n && 300n <= range.toBlock
          ? [rawLog({ blockNumber: 300n }), rawLog({ buyer: other, blockNumber: 301n })]
          : []
      )),
    })) {
      found.push(...batch.purchases.map((purchase) => purchase.chapterId));
    }
    expect(found).toEqual([chapterId]);
  });

  it("resumes from the saved cursor and keeps earlier entitlements", async () => {
    const nextChapter = keccak256(stringToHex("chapter-2"));
    const batches: Array<Array<{ fromBlock: bigint; toBlock: bigint }>> = [];
    let saved: { scannedTo: string; chapterIds: string[] } | undefined;
    const ids = await syncPurchaseLogs({
      contract,
      buyer,
      startBlock: 0n,
      latest: 4300n,
      stored: { scannedTo: "4000", chapterIds: [chapterId] },
      getLogs: async (ranges) => {
        batches.push(ranges);
        return ranges.map((range) => (
          range.fromBlock <= 4200n && 4200n <= range.toBlock
            ? [rawLog({ chapterId: nextChapter, blockNumber: 4200n })]
            : []
        ));
      },
      onUpdate: (index) => {
        saved = index;
      },
    });
    expect(batches).toEqual([[{ fromBlock: 3937n, toBlock: 4300n }]]);
    expect(ids).toEqual([chapterId, nextChapter]);
    expect(saved).toEqual({ scannedTo: "4300", chapterIds: [chapterId, nextChapter] });
  });
});
