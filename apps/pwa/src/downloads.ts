export type DownloadRecord = {
  chapterId: string;
  title: string;
  publisher: string;
  content: string;
  blob: Blob;
  savedAt: number;
};

const DB_NAME = "motto";
const STORE = "downloads";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      if (!request.result.objectStoreNames.contains("hpke")) request.result.createObjectStore("hpke");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveDownload(record: DownloadRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record, record.chapterId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadDownloads(): Promise<DownloadRecord[]> {
  const db = await openDb();
  const result = await new Promise<DownloadRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as DownloadRecord[]);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result.sort((a, b) => b.savedAt - a.savedAt);
}

export async function getDownload(chapterId: string): Promise<DownloadRecord | undefined> {
  const db = await openDb();
  const result = await new Promise<DownloadRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).get(chapterId);
    request.onsuccess = () => resolve(request.result as DownloadRecord | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result;
}

export async function removeDownload(chapterId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(chapterId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
