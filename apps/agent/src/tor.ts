import { socksDispatcher } from "fetch-socks";

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function createTorFetch(proxy: string): FetchLike {
  const url = new URL(proxy);
  if (url.protocol !== "socks5:" && url.protocol !== "socks5h:") {
    throw new Error("Motto agents require a SOCKS5 Tor proxy");
  }
  const dispatcher = socksDispatcher({
    type: 5,
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port || 9050),
    ...(url.username ? { userId: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
  });
  return (input, init = {}) =>
    fetch(input, { ...init, dispatcher } as unknown as RequestInit);
}
