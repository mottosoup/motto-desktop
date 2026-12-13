import { parseEther } from "viem";

function parseInteger(value: string): number {
  const text = value.trim();
  if (!/^\d+$/.test(text)) throw new Error("Chapter number must be a whole number.");
  const index = Number(text);
  if (!Number.isSafeInteger(index)) throw new Error("Chapter number is too large.");
  return index;
}

export function parseChapterNumber(value: string): number {
  const index = parseInteger(value);
  if (index < 1) throw new Error("Chapter number must be a positive whole number.");
  return index;
}

export function parseChainIndex(value: string): number {
  return parseInteger(value);
}

export function parsePaidPrice(value: string): bigint {
  const text = value.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(text)) {
    throw new Error("Enter a price greater than 0, up to 18 decimals.");
  }
  const price = parseEther(text);
  if (price <= 0n) throw new Error("Enter a price greater than 0, up to 18 decimals.");
  return price;
}
