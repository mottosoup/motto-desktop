import type { Address } from "viem";

export type PublisherProfile = {
  address: Address;
  name: string;
  handle: string;
  bio: string;
  accent: string;
};

const FOLLOWS_KEY = "motto.follows";
const CURRENT_KEY = "motto.currentPublisher";

const demoAddress = (import.meta.env.VITE_DEMO_PUBLISHER ?? "").toLowerCase() as Address;

export const demoPublisher: PublisherProfile | undefined = demoAddress
  ? {
      address: demoAddress,
      name: import.meta.env.VITE_DEMO_PUBLISHER_NAME ?? "Mina Park",
      handle: import.meta.env.VITE_DEMO_PUBLISHER_HANDLE ?? "mina",
      bio: import.meta.env.VITE_DEMO_PUBLISHER_BIO ?? "Fantasy, quiet horror, and strange little adventures.",
      accent: "lilac",
    }
  : undefined;

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function profileFor(address: string): PublisherProfile {
  const normalized = address.toLowerCase() as Address;
  if (demoPublisher && normalized === demoPublisher.address) return demoPublisher;
  return {
    address: normalized,
    name: shortAddress(normalized),
    handle: shortAddress(normalized),
    bio: "Independent publisher",
    accent: "mint",
  };
}

export function loadFollows(): PublisherProfile[] {
  try {
    const raw = localStorage.getItem(FOLLOWS_KEY);
    return raw ? (JSON.parse(raw) as PublisherProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveFollows(follows: PublisherProfile[]): void {
  localStorage.setItem(FOLLOWS_KEY, JSON.stringify(follows));
}

export function followPublisher(profile: PublisherProfile): PublisherProfile[] {
  const next = [profile, ...loadFollows().filter((entry) => entry.address !== profile.address)];
  saveFollows(next);
  return next;
}

export function unfollowPublisher(address: string): PublisherProfile[] {
  const next = loadFollows().filter((entry) => entry.address !== address.toLowerCase());
  saveFollows(next);
  return next;
}

export function currentPublisher(): PublisherProfile | undefined {
  const stored = localStorage.getItem(CURRENT_KEY);
  if (stored) return profileFor(stored);
  return loadFollows()[0] ?? demoPublisher;
}

export function setCurrentPublisher(address: string): void {
  localStorage.setItem(CURRENT_KEY, address.toLowerCase());
}

export function ensureDemoFollow(): void {
  if (demoPublisher && loadFollows().length === 0) {
    saveFollows([demoPublisher]);
    setCurrentPublisher(demoPublisher.address);
  }
}

export function parsePublisherLink(value: string): Address | undefined {
  const address = value.match(/0x[0-9a-fA-F]{40}/)?.[0];
  return address ? (address.toLowerCase() as Address) : undefined;
}
