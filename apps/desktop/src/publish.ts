import Arweave, { type JWKInterface } from "arweave";
import { invoke } from "@tauri-apps/api/core";
import { base64UrlDecode } from "@motto/protocol";
import { bytesToHex, type Hex } from "viem";
import { loadSettings, networkProxy } from "./settings.js";

export function createArweave(gateway: string): Arweave {
  const url = new URL(gateway);
  return Arweave.init({
    host: url.hostname,
    port: url.port || (url.protocol === "https:" ? "443" : "80"),
    protocol: url.protocol.replace(":", ""),
  });
}

export async function arweaveAddress(jwk: JWKInterface, gateway: string): Promise<string> {
  return createArweave(gateway).wallets.jwkToAddress(jwk);
}

async function priceFor(length: number): Promise<string> {
  const settings = loadSettings();
  return invoke<string>("arweave_price", {
    proxy: networkProxy(settings),
    gateway: settings.gateway,
    bytes: length,
  });
}

export async function quoteArweave(lengths: number[]): Promise<bigint[]> {
  return Promise.all(lengths.map(async (length) => BigInt((await priceFor(length)).trim())));
}

async function transactionParams(length: number): Promise<{ last_tx: string; reward: string }> {
  const settings = loadSettings();
  const [last_tx, reward] = await Promise.all([
    invoke<string>("arweave_anchor", { proxy: networkProxy(settings), gateway: settings.gateway }),
    priceFor(length),
  ]);
  return { last_tx: last_tx.trim(), reward: reward.trim() };
}

export async function uploadData(jwk: JWKInterface, data: string | Uint8Array): Promise<string> {
  const settings = loadSettings();
  const arweave = createArweave(settings.gateway);
  const length = typeof data === "string" ? new TextEncoder().encode(data).length : data.length;
  const transaction = await arweave.createTransaction({ data, ...(await transactionParams(length)) });
  await arweave.transactions.sign(transaction, jwk);
  await invoke<string>("arweave_post", {
    proxy: networkProxy(settings),
    gateway: settings.gateway,
    body: JSON.stringify(transaction.toJSON()),
  });
  return transaction.id;
}

export async function sendArweave(
  jwk: JWKInterface,
  target: string,
  quantity: string,
): Promise<string> {
  const settings = loadSettings();
  const arweave = createArweave(settings.gateway);
  const transaction = await arweave.createTransaction({
    target,
    quantity,
    ...(await transactionParams(0)),
  });
  await arweave.transactions.sign(transaction, jwk);
  await invoke<string>("arweave_post", {
    proxy: networkProxy(settings),
    gateway: settings.gateway,
    body: JSON.stringify(transaction.toJSON()),
  });
  return transaction.id;
}

export function arweaveIdToBytes32(id: string): Hex {
  const bytes = base64UrlDecode(id);
  if (bytes.length !== 32) throw new Error("Arweave id must be 32 bytes");
  return bytesToHex(bytes);
}
