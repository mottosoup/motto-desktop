import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha256 as nobleSha256 } from "@noble/hashes/sha2.js";
import { sha256, type Address, type Hex } from "viem";
import { contentAd } from "./context.js";
import { base64UrlDecode, base64UrlEncode, randomBytes } from "./encoding.js";
import { decryptContent, encryptContent } from "./hpke.js";

export const DEFAULT_FREE_PASSWORD = "motto-free-v1";
export const FREE_KDF_ITERATIONS = 210_000;

export type PreparedFreeContent = {
  ciphertext: Uint8Array;
  salt: string;
  iterations: number;
  plaintextHash: Hex;
  contentHash: Hex;
};

function deriveKey(password: string, salt: Uint8Array, iterations: number): Uint8Array {
  return pbkdf2(nobleSha256, new TextEncoder().encode(password), salt, { c: iterations, dkLen: 32 });
}

export function prepareFreeContent(input: {
  plaintext: Uint8Array;
  password: string;
  chainId: number;
  contract: Address;
  publisher: Address;
  chapterIndex: number;
}): PreparedFreeContent {
  const salt = randomBytes(16);
  const key = deriveKey(input.password, salt, FREE_KDF_ITERATIONS);
  const plaintextHash = sha256(input.plaintext);
  const ad = contentAd({
    chainId: input.chainId,
    contract: input.contract,
    publisher: input.publisher,
    chapterIndex: input.chapterIndex,
    plaintextHash,
  });
  const ciphertext = encryptContent({ plaintext: input.plaintext, key, ad });
  return {
    ciphertext,
    salt: base64UrlEncode(salt),
    iterations: FREE_KDF_ITERATIONS,
    plaintextHash,
    contentHash: sha256(ciphertext),
  };
}

export function decryptFreeContent(input: {
  ciphertext: Uint8Array;
  password: string;
  salt: string;
  iterations: number;
  plaintextHash: Hex;
  chainId: number;
  contract: Address;
  publisher: Address;
  chapterIndex: number;
}): Uint8Array {
  const key = deriveKey(input.password, base64UrlDecode(input.salt), input.iterations);
  const ad = contentAd({
    chainId: input.chainId,
    contract: input.contract,
    publisher: input.publisher,
    chapterIndex: input.chapterIndex,
    plaintextHash: input.plaintextHash,
  });
  const plaintext = decryptContent({ ciphertext: input.ciphertext, key, ad });
  if (sha256(plaintext) !== input.plaintextHash) throw new Error("plaintext hash mismatch");
  return plaintext;
}
