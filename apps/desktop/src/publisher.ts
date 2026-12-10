import Arweave, { type JWKInterface } from "arweave";
import { invoke } from "@tauri-apps/api/core";
import { base64UrlDecode } from "@motto/protocol";
import { bytesToHex, type Hex } from "viem";
import { loadSettings } from "./settings.js";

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

export async function uploadData(jwk: JWKInterface, data: string | Uint8Array): Promise<string> {
  const settings = loadSettings();
  const arweave = createArweave(settings.gateway);
  const transaction = await arweave.createTransaction({ data });
  await arweave.transactions.sign(transaction, jwk);
  await invoke<string>("arweave_post", {
    proxy: settings.proxy,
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
