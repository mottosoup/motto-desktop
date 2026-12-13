import { useQuery } from "@tanstack/react-query";

export type UsdPrices = { ar: number; sei: number };

const URL = "https://api.coingecko.com/api/v3/simple/price?ids=arweave,sei-network&vs_currencies=usd";
const KEY = "motto.usd-prices.v1";

function cachedPrices(): UsdPrices | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as (UsdPrices & { at: number }) | null;
    if (!value || Date.now() - value.at > 10 * 60_000 || !(value.ar > 0) || !(value.sei > 0)) return undefined;
    return { ar: value.ar, sei: value.sei };
  } catch {
    return undefined;
  }
}

export function useUsdPrices() {
  return useQuery<UsdPrices>({
    queryKey: ["usd-prices"],
    queryFn: async () => {
      const response = await fetch(URL, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(`USD price request failed: ${response.status}`);
      const body = (await response.json()) as { arweave?: { usd?: number }; "sei-network"?: { usd?: number } };
      const ar = body.arweave?.usd;
      const sei = body["sei-network"]?.usd;
      if (!ar || !sei || ar <= 0 || sei <= 0) throw new Error("USD price response missing values.");
      localStorage.setItem(KEY, JSON.stringify({ ar, sei, at: Date.now() }));
      return { ar, sei };
    },
    initialData: cachedPrices,
    staleTime: 2 * 60_000,
    refetchInterval: 2 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}
