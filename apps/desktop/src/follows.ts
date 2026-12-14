import type { Address } from "viem";

const KEY = "motto.publisher.v1";

export function loadPublisher(): Address | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    return raw && /^0x[0-9a-fA-F]{40}$/.test(raw) ? (raw.toLowerCase() as Address) : undefined;
  } catch {
    return undefined;
  }
}

export function savePublisher(address: Address): void {
  localStorage.setItem(KEY, address.toLowerCase());
}
