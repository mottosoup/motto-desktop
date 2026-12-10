import { describe, expect, it } from "vitest";
import {
  computeChapterId,
  contentAd,
  decryptContent,
  encryptContent,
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
  unpackWrappedKey,
  verifyManifest,
  type PaidManifestPayload,
} from "../src/index.js";
import { base64UrlEncode, concatBytes, randomBytes } from "../src/encoding.js";
import { hexToBytes, keccak256, stringToHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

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
