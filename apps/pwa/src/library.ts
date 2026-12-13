export type LibraryItem = {
  chapterId: string;
  title: string;
  publisher: string;
  content: string;
  savedAt: number;
  needsKey?: boolean;
};

const KEY = "motto.library";

export function loadLibrary(): LibraryItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as LibraryItem[]) : [];
  } catch {
    return [];
  }
}

export function saveLibraryItem(item: LibraryItem): void {
  const current = loadLibrary().filter((entry) => entry.chapterId !== item.chapterId);
  localStorage.setItem(KEY, JSON.stringify([item, ...current]));
}
