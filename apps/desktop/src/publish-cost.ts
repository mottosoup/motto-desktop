import { formatUnits } from "viem";

export function totalArweave(content: bigint, manifest: bigint): bigint {
  return content + manifest;
}

export function totalSei(gas: bigint, gasPrice: bigint): bigint {
  return gas * gasPrice;
}

export function formatAmount(value: bigint, decimals: number, digits = 8): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const scale = 10n ** BigInt(digits);
  const rounded = (absolute * scale + 10n ** BigInt(decimals) / 2n) / 10n ** BigInt(decimals);
  const raw = rounded.toString().padStart(digits + 1, "0");
  const whole = raw.slice(0, -digits);
  const fraction = raw.slice(-digits).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

export function isAffordable(balance: bigint, cost: bigint): boolean {
  return balance >= cost;
}
