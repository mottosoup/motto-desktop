import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadPublisher, savePublisher } from "./follows.js";

const values = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, value),
  removeItem: (key: string) => values.delete(key),
  clear: () => values.clear(),
});

describe("publisher follow", () => {
  beforeEach(() => values.clear());

  it("remembers a publisher address", () => {
    savePublisher("0x1111111111111111111111111111111111111111");
    expect(loadPublisher()).toBe("0x1111111111111111111111111111111111111111");
  });

  it("ignores invalid stored values", () => {
    values.set("motto.publisher.v1", "not-an-address");
    expect(loadPublisher()).toBeUndefined();
  });
});
