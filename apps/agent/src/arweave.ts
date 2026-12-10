import Arweave, { type JWKInterface } from "arweave";
import { readFile } from "node:fs/promises";
import { base64UrlDecode, base64UrlEncode, type AgentDescriptor } from "@motto/protocol";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import type { AgentConfig } from "./config.js";
import type { FetchLike } from "./tor.js";
import { createTorFetch } from "./tor.js";

export function arweaveId(txId: Hex): string {
  return base64UrlEncode(hexToBytes(txId));
}

export async function fetchJson(fetcher: FetchLike, gateway: string, txId: string): Promise<unknown> {
  const response = await fetcher(`${gateway.replace(/\/$/, "")}/${txId}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Arweave ${response.status}`);
  return response.json();
}

function arweaveClient(gateway: string): Arweave {
  const url = new URL(gateway);
  return Arweave.init({
    host: url.hostname,
    port: url.port || (url.protocol === "https:" ? "443" : "80"),
    protocol: url.protocol.replace(":", ""),
  });
}

export async function publishDescriptor(config: AgentConfig, descriptor: AgentDescriptor): Promise<Hex> {
  const jwk = JSON.parse(await readFile(config.arweaveJwkFile, "utf8")) as JWKInterface;
  const arweave = arweaveClient(config.gateway);
  const transaction = await arweave.createTransaction({ data: JSON.stringify(descriptor) });
  await arweave.transactions.sign(transaction, jwk);
  const response = await createTorFetch(config.proxy)(`${config.gateway.replace(/\/$/, "")}/tx`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(transaction.toJSON()),
  });
  if (!response.ok) throw new Error(`Arweave descriptor upload failed: ${response.status}`);
  return descriptorTxBytes(transaction.id);
}

export function descriptorTxBytes(id: string): Hex {
  const bytes = base64UrlDecode(id);
  if (bytes.length !== 32) throw new Error("descriptor tx must be 32 bytes");
  return bytesToHex(bytes);
}
