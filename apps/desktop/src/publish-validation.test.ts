import { describe, expect, it } from "vitest";
import { parseChainIndex, parseChapterNumber, parsePaidPrice } from "./publish-validation.js";

describe("publish preflight", () => {
  it("rejects empty and non-positive chapter numbers", () => {
    expect(() => parseChapterNumber("")).toThrow();
    expect(() => parseChapterNumber("0")).toThrow();
    expect(() => parseChapterNumber("-1")).toThrow();
    expect(() => parseChapterNumber("1.5")).toThrow();
    expect(parseChapterNumber(" 12 ")).toBe(12);
    expect(parseChainIndex("0")).toBe(0);
  });

  it("rejects zero and malformed prices before a job is created", () => {
    expect(() => parsePaidPrice("")).toThrow();
    expect(() => parsePaidPrice("0")).toThrow();
    expect(() => parsePaidPrice("-1")).toThrow();
    expect(() => parsePaidPrice("1.1234567890123456789")).toThrow();
    expect(parsePaidPrice("0.01")).toBe(10_000_000_000_000_000n);
  });
});
