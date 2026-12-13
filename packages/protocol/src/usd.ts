import { formatUnits } from "viem";

export function usdValue(value: bigint | string, decimals: number, rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return Number.NaN;
  try {
    return Number(typeof value === "string" ? value : formatUnits(value, decimals)) * rate;
  } catch {
    return Number.NaN;
  }
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const digits = Math.abs(value) > 0 && Math.abs(value) < 0.01 ? 6 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}
