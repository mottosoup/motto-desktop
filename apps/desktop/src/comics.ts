export type Comic = {
  id: string;
  title: string;
  description: string;
  accent: "lilac" | "mint" | "apricot";
  createdAt: number;
  hidden?: string[];
};

const KEY = "motto.comics.v1";
const accents: Comic["accent"][] = ["lilac", "mint", "apricot"];

export function loadComics(): Comic[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Comic[]) : [];
  } catch {
    return [];
  }
}

export function saveComics(comics: Comic[]): void {
  localStorage.setItem(KEY, JSON.stringify(comics));
}

export function createComic(title: string, description: string, existing: Comic[]): Comic[] {
  const comic: Comic = {
    id: crypto.randomUUID(),
    title: title.trim(),
    description: description.trim(),
    accent: accents[existing.length % accents.length] ?? "lilac",
    createdAt: Date.now(),
  };
  const next = [comic, ...existing];
  saveComics(next);
  return next;
}

export function updateComic(id: string, patch: Partial<Pick<Comic, "title" | "description">>, existing: Comic[]): Comic[] {
  const next = existing.map((comic) => (comic.id === id ? { ...comic, ...patch } : comic));
  saveComics(next);
  return next;
}

export function setChapterArchived(id: string, chapterId: string, archived: boolean, existing: Comic[]): Comic[] {
  const next = existing.map((comic) => {
    if (comic.id !== id) return comic;
    const hidden = new Set(comic.hidden ?? []);
    if (archived) hidden.add(chapterId);
    else hidden.delete(chapterId);
    return { ...comic, hidden: [...hidden] };
  });
  saveComics(next);
  return next;
}

const UNFILED_KEY = "motto.unfiled.hidden.v1";

export function loadUnfiledHidden(): string[] {
  try {
    const raw = localStorage.getItem(UNFILED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function setUnfiledChapterArchived(chapterId: string, archived: boolean): string[] {
  const hidden = new Set(loadUnfiledHidden());
  if (archived) hidden.add(chapterId);
  else hidden.delete(chapterId);
  const next = [...hidden];
  localStorage.setItem(UNFILED_KEY, JSON.stringify(next));
  return next;
}
