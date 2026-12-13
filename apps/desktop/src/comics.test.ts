import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createComic,
  loadComics,
  loadUnfiledHidden,
  setChapterArchived,
  setUnfiledChapterArchived,
} from "./comics.js";

const values = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, value),
  removeItem: (key: string) => values.delete(key),
  clear: () => values.clear(),
});

describe("comic chapter library", () => {
  beforeEach(() => values.clear());

  it("creates comics", () => {
    const comics = createComic("Glass Harbor", "A mystery.", []);
    expect(comics).toHaveLength(1);
    expect(loadComics()[0]?.title).toBe("Glass Harbor");
  });

  it("archives and restores chapters per comic", () => {
    const comics = createComic("Glass Harbor", "", []);
    const id = comics[0]!.id;
    const archived = setChapterArchived(id, "0xabc", true, comics);
    expect(archived[0]?.hidden).toEqual(["0xabc"]);
    const restored = setChapterArchived(id, "0xabc", false, archived);
    expect(restored[0]?.hidden).toEqual([]);
  });

  it("archives chapters outside a comic", () => {
    expect(setUnfiledChapterArchived("0xdef", true)).toEqual(["0xdef"]);
    expect(loadUnfiledHidden()).toEqual(["0xdef"]);
    expect(setUnfiledChapterArchived("0xdef", false)).toEqual([]);
  });
});
