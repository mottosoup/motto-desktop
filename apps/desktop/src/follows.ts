import type { Address } from "viem";

const KEY = "motto.publishers.v2";
const LEGACY_KEY = "motto.publisher.v1";
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function parseAddress(value: unknown): Address | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return ADDRESS.test(trimmed) ? (trimmed.toLowerCase() as Address) : undefined;
}

function parsePublishers(raw: string | null): Address[] | undefined {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return undefined;
    const addresses = value.map(parseAddress).filter((entry): entry is Address => entry !== undefined);
    return [...new Set(addresses)];
  } catch {
    return undefined;
  }
}

export function loadPublishers(): Address[] {
  try {
    const current = parsePublishers(localStorage.getItem(KEY));
    if (current) return current;
    const legacy = parseAddress(localStorage.getItem(LEGACY_KEY));
    if (!legacy) return [];
    localStorage.setItem(KEY, JSON.stringify([legacy]));
    return [legacy];
  } catch {
    return [];
  }
}

export function addPublisher(address: Address): Address[] {
  const normalized = parseAddress(address);
  if (!normalized) return loadPublishers();
  const next = [normalized, ...loadPublishers().filter((entry) => entry !== normalized)];
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
