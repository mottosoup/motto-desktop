import Arweave, { type JWKInterface } from "arweave";
import { type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const DB_NAME = "motto-native-wallet";
const STORE = "vault";
const RECORD_KEY = "record";
const ITERATIONS = 310_000;

export type VaultData = {
  version: 1;
  address: Address;
  arweaveAddress: string;
  seiPrivateKey: Hex;
  arweaveJwk: JWKInterface;
};

export type EncryptedVault = {
  version: 1;
  address: Address;
  arweaveAddress: string;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadVaultRecord(): Promise<EncryptedVault | undefined> {
  const db = await openDb();
  const record = await new Promise<EncryptedVault | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(RECORD_KEY);
    request.onsuccess = () => resolve(request.result as EncryptedVault | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return record;
}

async function saveVaultRecord(record: EncryptedVault): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record, RECORD_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearVaultRecord(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(RECORD_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptVault(data: VaultData, passphrase: string): Promise<EncryptedVault> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(JSON.stringify(data)),
  );
  return {
    version: 1,
    address: data.address,
    arweaveAddress: data.arweaveAddress,
    iterations: ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    createdAt: new Date().toISOString(),
  };
}

async function decryptVault(record: EncryptedVault, passphrase: string): Promise<VaultData> {
  if (record.version !== 1) throw new Error("Unsupported wallet version.");
  const salt = base64ToBytes(record.salt);
  const iv = base64ToBytes(record.iv);
  const key = await deriveKey(passphrase, salt, record.iterations);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      base64ToBytes(record.ciphertext) as BufferSource,
    );
  } catch {
    throw new Error("Wrong passphrase.");
  }
  const data = JSON.parse(new TextDecoder().decode(plaintext)) as VaultData;
  if (data.version !== 1) throw new Error("Unsupported wallet data.");
  const account = privateKeyToAccount(data.seiPrivateKey);
  if (account.address.toLowerCase() !== record.address.toLowerCase()) throw new Error("Wallet address mismatch.");
  const arweave = Arweave.init({ host: "arweave.net", port: 443, protocol: "https" });
  const arweaveAddress = await arweave.wallets.jwkToAddress(data.arweaveJwk);
  if (arweaveAddress !== record.arweaveAddress) throw new Error("Arweave address mismatch.");
  return data;
}

export async function createVault(passphrase: string, existingArweaveJwk?: JWKInterface): Promise<{ record: EncryptedVault; data: VaultData }> {
  if (passphrase.length < 8) throw new Error("Use at least 8 characters.");
  const seiPrivateKey = generatePrivateKey();
  const account = privateKeyToAccount(seiPrivateKey);
  const arweave = Arweave.init({ host: "arweave.net", port: 443, protocol: "https" });
  const arweaveJwk = existingArweaveJwk ?? (await arweave.wallets.generate());
  if (arweaveJwk.kty !== "RSA") throw new Error("Arweave key must be an RSA JWK.");
  const arweaveAddress = await arweave.wallets.jwkToAddress(arweaveJwk);
  const data: VaultData = {
    version: 1,
    address: account.address,
    arweaveAddress,
    seiPrivateKey,
    arweaveJwk,
  };
  const record = await encryptVault(data, passphrase);
  await saveVaultRecord(record);
  return { record, data };
}

export async function unlockVault(record: EncryptedVault, passphrase: string): Promise<VaultData> {
  return decryptVault(record, passphrase);
}

export async function importVault(record: EncryptedVault, passphrase: string): Promise<VaultData> {
  const data = await decryptVault(record, passphrase);
  await saveVaultRecord(record);
  return data;
}

export function exportVault(record: EncryptedVault): string {
  return JSON.stringify(record, null, 2);
}

export function parseVaultBackup(value: string): EncryptedVault {
  const parsed = JSON.parse(value) as EncryptedVault;
  if (
    parsed.version !== 1 ||
    !parsed.address ||
    !parsed.arweaveAddress ||
    !parsed.salt ||
    !parsed.iv ||
    !parsed.ciphertext ||
    !parsed.iterations
  ) {
    throw new Error("Not a Motto wallet backup.");
  }
  return parsed;
}
