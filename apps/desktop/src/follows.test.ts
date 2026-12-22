import { beforeEach, describe, expect, it, vi } from "vitest";
import { addPublisher, loadPublishers } from "./follows.js";

const values = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, value),
  removeItem: (key: string) => values.delete(key),
  clear: () => values.clear(),
});

const first = "0x1111111111111111111111111111111111111111";
const second = "0x2222222222222222222222222222222222222222";

describe("publisher follows", () => {
  beforeEach(() => values.clear());

  it("remembers multiple publishers without duplicates", () => {
    expect(addPublisher(first)).toEqual([first]);
    expect(addPublisher(second)).toEqual([second, first]);
    expect(addPublisher(first)).toEqual([first, second]);
    expect(loadPublishers()).toEqual([first, second]);
  });

  it("migrates the legacy single-publisher value", () => {
    values.set("motto.publisher.v1", first);
    expect(loadPublishers()).toEqual([first]);
    expect(values.get("motto.publishers.v2")).toBe(JSON.stringify([first]));
  });

  it("ignores invalid stored values", () => {
    values.set("motto.publishers.v2", "not-json");
    values.set("motto.publisher.v1", "not-an-address");
    expect(loadPublishers()).toEqual([]);
  });
});
