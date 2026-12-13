export type Comic = {
  id: string;
  title: string;
  description: string;
  accent: "lilac" | "mint" | "apricot";
  createdAt: number;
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
