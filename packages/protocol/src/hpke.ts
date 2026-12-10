import { Chacha20Poly1305 } from "@hpke/chacha20poly1305";
import { CipherSuite, HkdfSha256 } from "@hpke/core";
import { DhkemX25519HkdfSha256 } from "@hpke/dhkem-x25519";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { assertBytes, concatBytes, randomBytes } from "./encoding.js";

const suite = new CipherSuite({
  kem: new DhkemX25519HkdfSha256(),
  kdf: new HkdfSha256(),
  aead: new Chacha20Poly1305(),
});

const LOW_ORDER = [
  "0x0000000000000000000000000000000000000000000000000000000000000000",
  "0x0100000000000000000000000000000000000000000000000000000000000000",
  "0xe0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800",
  "0x5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157",
  "0xecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
  "0xedffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
  "0xeeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
].map((value) => hexToBytes(value as Hex));

export function isLowOrderX25519(publicKey: Uint8Array): boolean {
  assertBytes(publicKey, 32, "public key");
  const head = bytesToHex(publicKey.slice(0, 31));
  const last = publicKey[31]! & 0x7f;
  return LOW_ORDER.some((candidate) => {
    const candidateHead = bytesToHex(candidate.slice(0, 31));
    const candidateLast = candidate[31]! & 0x7f;
    return head === candidateHead && last === candidateLast;
  });
}

export type HpkeKeyPair = {
  publicKey: Uint8Array;
  privateKey: CryptoKey;
};

export async function generateHpkeKeyPair(): Promise<HpkeKeyPair> {
  const pair = await suite.kem.generateKeyPair();
  const publicKey = new Uint8Array(await suite.kem.serializePublicKey(pair.publicKey));
  if (isLowOrderX25519(publicKey)) {
    throw new Error("generated low-order public key");
  }
  return { publicKey, privateKey: pair.privateKey };
}

export async function sealToPublicKey(input: {
  publicKey: Uint8Array;
  plaintext: Uint8Array;
  info: Uint8Array;
}): Promise<{ enc: Uint8Array; ciphertext: Uint8Array }> {
  assertBytes(input.publicKey, 32, "public key");
  if (isLowOrderX25519(input.publicKey)) {
    throw new Error("low-order public key");
  }
  const recipientPublicKey = await suite.kem.deserializePublicKey(input.publicKey);
  const sender = await suite.createSenderContext({
    recipientPublicKey,
    info: input.info,
  });
  const ciphertext = new Uint8Array(await sender.seal(input.plaintext));
  return { enc: new Uint8Array(sender.enc), ciphertext };
}

export async function openWithPrivateKey(input: {
  privateKey: CryptoKey;
  enc: Uint8Array;
  ciphertext: Uint8Array;
  info: Uint8Array;
}): Promise<Uint8Array> {
  const recipient = await suite.createRecipientContext({
    recipientKey: input.privateKey,
    enc: input.enc,
    info: input.info,
  });
  return new Uint8Array(await recipient.open(input.ciphertext));
}

export function packWrappedKey(enc: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  assertBytes(enc, 32, "enc");
  return concatBytes(enc, ciphertext);
}

export function unpackWrappedKey(wrapped: Uint8Array): { enc: Uint8Array; ciphertext: Uint8Array } {
  if (wrapped.length < 33) {
    throw new Error("wrapped key too short");
  }
  return { enc: wrapped.slice(0, 32), ciphertext: wrapped.slice(32) };
}

export function randomChapterKey(): Uint8Array {
  return randomBytes(32);
}

export function encryptContent(input: {
  plaintext: Uint8Array;
  key: Uint8Array;
  ad: Uint8Array;
}): Uint8Array {
  assertBytes(input.key, 32, "chapter key");
  const nonce = randomBytes(24);
  const cipher = xchacha20poly1305(input.key, nonce, input.ad);
  return concatBytes(nonce, cipher.encrypt(input.plaintext));
}

export function decryptContent(input: {
  ciphertext: Uint8Array;
  key: Uint8Array;
  ad: Uint8Array;
}): Uint8Array {
  assertBytes(input.key, 32, "chapter key");
  if (input.ciphertext.length < 25) {
    throw new Error("ciphertext too short");
  }
  const nonce = input.ciphertext.slice(0, 24);
  const body = input.ciphertext.slice(24);
  const cipher = xchacha20poly1305(input.key, nonce, input.ad);
  return cipher.decrypt(body);
}

export type SerializedHpkeKeyPair = {
  publicKey: string;
  privateKey: string;
};

export async function serializeHpkeKeyPair(pair: HpkeKeyPair): Promise<SerializedHpkeKeyPair> {
  const privateKey = new Uint8Array(await suite.kem.serializePrivateKey(pair.privateKey));
  return { publicKey: bytesToHex(pair.publicKey), privateKey: bytesToHex(privateKey) };
}

export async function importHpkeKeyPair(input: SerializedHpkeKeyPair): Promise<HpkeKeyPair> {
  const publicBytes = hexToBytes(input.publicKey as Hex);
  const privateBytes = hexToBytes(input.privateKey as Hex);
  assertBytes(publicBytes, 32, "public key");
  assertBytes(privateBytes, 32, "private key");
  return {
    publicKey: publicBytes,
    privateKey: await suite.kem.deserializePrivateKey(privateBytes),
  };
}
