import { useQuery } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { loadSettings, networkProxy } from "./settings.js";

export type UsdPrices = { ar: number; sei: number };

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
      const prices = await invoke<UsdPrices>("usd_prices", { proxy: networkProxy(loadSettings()) });
      if (!(prices.ar > 0) || !(prices.sei > 0)) throw new Error("Invalid USD prices.");
      localStorage.setItem(KEY, JSON.stringify({ ...prices, at: Date.now() }));
      return prices;
    },
    initialData: cachedPrices,
    staleTime: 2 * 60_000,
    refetchInterval: 2 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}
