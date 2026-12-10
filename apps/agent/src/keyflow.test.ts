import {
  generateHpkeKeyPair,
  grantInfo,
  keywrapInfo,
  openWithPrivateKey,
  packWrappedKey,
  randomChapterKey,
  sealToPublicKey,
  unpackWrappedKey,
} from "@motto/protocol";
import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes, type Address, type Hex } from "viem";

const chainId = 1328;
const contract = `0x${"4".repeat(40)}` as Address;
const chapterId = `0x${"5".repeat(64)}` as Hex;
const manifestHash = `0x${"6".repeat(64)}` as Hex;

describe("agent key flow", () => {
  it("unwraps the publisher grant and wraps for the buyer", async () => {
    const agent = await generateHpkeKeyPair();
    const buyer = await generateHpkeKeyPair();
    const chapterKey = randomChapterKey();
    const publisherGrant = await sealToPublicKey({
      publicKey: agent.publicKey,
      plaintext: chapterKey,
      info: grantInfo({ chainId, contract, chapterId, agent: `0x${"7".repeat(40)}` }),
    });
    const grantBytes = unpackWrappedKey(packWrappedKey(publisherGrant.enc, publisherGrant.ciphertext));
    const recovered = await openWithPrivateKey({
      privateKey: agent.privateKey,
      enc: grantBytes.enc,
      ciphertext: grantBytes.ciphertext,
      info: grantInfo({ chainId, contract, chapterId, agent: `0x${"7".repeat(40)}` }),
    });

    const buyerPub = buyer.publicKey;
    const wrapped = await sealToPublicKey({
      publicKey: buyerPub,
      plaintext: recovered,
      info: keywrapInfo({
        chainId,
        contract,
        chapterId,
        buyer: `0x${"8".repeat(40)}`,
        buyerHpkePublicKey: buyerPub,
        manifestHash,
      }),
    });
    const outgoing = unpackWrappedKey(packWrappedKey(wrapped.enc, wrapped.ciphertext));
    const buyerKey = await openWithPrivateKey({
      privateKey: buyer.privateKey,
      enc: outgoing.enc,
      ciphertext: outgoing.ciphertext,
      info: keywrapInfo({
        chainId,
        contract,
        chapterId,
        buyer: `0x${"8".repeat(40)}`,
        buyerHpkePublicKey: buyerPub,
        manifestHash,
      }),
    });
    expect(bytesToHex(buyerKey)).toBe(bytesToHex(chapterKey));
    expect(buyerKey.length).toBe(32);
    expect(hexToBytes(bytesToHex(recovered))).toEqual(recovered);
  });
});
