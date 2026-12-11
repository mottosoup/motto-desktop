import type { HpkeKeyPair } from "@motto/protocol";

const DB_NAME = "motto";
const STORE = "hpke";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      if (!request.result.objectStoreNames.contains("downloads")) request.result.createObjectStore("downloads");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveKey(chapterId: string, pair: HpkeKeyPair): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(pair, chapterId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadKey(chapterId: string): Promise<HpkeKeyPair | undefined> {
  const db = await openDb();
  const result = await new Promise<HpkeKeyPair | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(chapterId);
    request.onsuccess = () => resolve(request.result as HpkeKeyPair | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result;
}
