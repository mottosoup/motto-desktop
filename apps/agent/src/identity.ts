import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  AgentDescriptorSchema,
  base64UrlEncode,
  generateHpkeKeyPair,
  importHpkeKeyPair,
  serializeHpkeKeyPair,
  signAgentDescriptor,
  verifyAgentDescriptor,
  type AgentDescriptor,
  type HpkeKeyPair,
} from "@motto/protocol";
import type { LocalAccount } from "viem";
import { z } from "zod";
import type { AgentConfig } from "./config.js";
import { descriptorTxBytes, publishDescriptor } from "./arweave.js";

const KeyFileSchema = z.object({
  publicKey: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  privateKey: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
});

async function loadOrCreateHpke(config: AgentConfig): Promise<HpkeKeyPair> {
  try {
    const parsed = KeyFileSchema.parse(JSON.parse(await readFile(config.hpkeKeyFile, "utf8")));
    return importHpkeKeyPair(parsed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const pair = await generateHpkeKeyPair();
    const serialized = await serializeHpkeKeyPair(pair);
    await mkdir(dirname(config.hpkeKeyFile), { recursive: true, mode: 0o700 });
    await writeFile(config.hpkeKeyFile, JSON.stringify(serialized), { mode: 0o600 });
    return pair;
  }
}

async function loadOrCreateDescriptor(
  config: AgentConfig,
  account: LocalAccount,
  pair: HpkeKeyPair,
): Promise<AgentDescriptor> {
  try {
    const descriptor = AgentDescriptorSchema.parse(JSON.parse(await readFile(config.descriptorFile, "utf8")));
    if (descriptor.address.toLowerCase() !== account.address.toLowerCase()) throw new Error("descriptor address");
    if (base64UrlEncode(pair.publicKey) !== descriptor.hpkePublicKey) throw new Error("descriptor key mismatch");
    if (!(await verifyAgentDescriptor(descriptor))) throw new Error("descriptor signature");
    return descriptor;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const descriptor = await signAgentDescriptor(account, {
      version: 1,
      type: "motto.agent",
      address: account.address,
      hpkePublicKey: base64UrlEncode(pair.publicKey),
      maxChapters: config.maxChapters,
      maxConcurrentReleases: config.maxConcurrentReleases,
      maxOffersPerHour: config.maxOffersPerHour,
      availability: "always",
      updatedAt: Math.floor(Date.now() / 1000),
    });
    await mkdir(dirname(config.descriptorFile), { recursive: true, mode: 0o700 });
    await writeFile(config.descriptorFile, JSON.stringify(descriptor), { mode: 0o600 });
    return descriptor;
  }
}

export async function loadIdentity(config: AgentConfig, account: LocalAccount) {
  const pair = await loadOrCreateHpke(config);
  const descriptor = await loadOrCreateDescriptor(config, account, pair);
  const descriptorTxId = config.descriptorTx
    ? descriptorTxBytes(config.descriptorTx)
    : await publishDescriptor(config, descriptor);
  return { pair, descriptor, descriptorTxId };
}
