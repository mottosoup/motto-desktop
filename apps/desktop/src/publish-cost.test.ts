import { describe, expect, it } from "vitest";
import { formatAmount, isAffordable, totalArweave, totalSei } from "./publish-cost.js";

describe("publish cost review", () => {
  it("sums both Arweave transactions and Sei gas", () => {
    expect(totalArweave(2_740_489_435n, 2_740_489_435n)).toBe(5_480_978_870n);
    expect(totalSei(100_000n, 1_000_000_000n)).toBe(100_000_000_000_000n);
  });

  it("formats AR and SEI without meaningless trailing zeros", () => {
    expect(formatAmount(5_480_978_870n, 12)).toBe("0.00548098");
    expect(formatAmount(100_000_000_000_000n, 18)).toBe("0.0001");
    expect(formatAmount(0n, 12)).toBe("0");
  });

  it("only allows confirmation when both balances cover the cost", () => {
    expect(isAffordable(10n, 10n)).toBe(true);
    expect(isAffordable(9n, 10n)).toBe(false);
  });
});
