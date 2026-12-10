import serialize from "canonicalize";
import { keccak256, toBytes, verifyMessage, type Hex, type LocalAccount } from "viem";
import {
  ChapterManifestSchema,
  type ChapterManifest,
  type ChapterManifestPayload,
} from "./types.js";

export function canonicalJson(value: unknown): string {
  const serialized = serialize(value);
  if (typeof serialized !== "string") {
    throw new Error("value is not canonicalizable");
  }
  return serialized;
}

export function manifestPayload(manifest: ChapterManifest): ChapterManifestPayload {
  const { signature: _signature, ...payload } = manifest;
  return payload;
}

export function manifestHash(input: ChapterManifest | ChapterManifestPayload): Hex {
  const payload = "signature" in input ? manifestPayload(input) : input;
  return keccak256(toBytes(canonicalJson(payload)));
}

export async function signManifest(
  account: LocalAccount,
  payload: ChapterManifestPayload,
): Promise<ChapterManifest> {
  const signature = await account.signMessage({ message: { raw: manifestHash(payload) } });
  return { ...payload, signature } as ChapterManifest;
}

export async function verifyManifest(manifest: ChapterManifest): Promise<boolean> {
  const parsed = ChapterManifestSchema.parse(manifest);
  return verifyMessage({
    address: parsed.publisher as `0x${string}`,
    message: { raw: manifestHash(parsed as ChapterManifest) },
    signature: parsed.signature as `0x${string}`,
  });
}

export function parseManifest(value: unknown): ChapterManifest {
  return ChapterManifestSchema.parse(value);
}
