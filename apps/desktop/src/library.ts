export type NativeLibraryItem = {
  chapterId: string;
  title: string;
  publisher: string;
  content: string;
  savedAt: number;
};

const KEY = "motto.desktop.library";

export function loadLibrary(): NativeLibraryItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as NativeLibraryItem[]) : [];
  } catch {
    return [];
  }
}

export function saveLibraryItem(item: NativeLibraryItem): void {
  const current = loadLibrary().filter((entry) => entry.chapterId !== item.chapterId);
  localStorage.setItem(KEY, JSON.stringify([item, ...current].slice(0, 200)));
}
