import { describe, expect, it } from "vitest";
import { toAmount } from "../src/server/money";

describe("toAmount", () => {
  it("pads to two decimals", () => {
    expect(toAmount("285000")).toBe("285000.00");
    expect(toAmount("195.2")).toBe("195.20");
    expect(toAmount(285000n)).toBe("285000.00");
  });

  it("truncates, never rounds", () => {
    expect(toAmount("195.209")).toBe("195.20");
    expect(toAmount("0.999")).toBe("0.99");
  });

  it("rejects numbers, negatives, zero and junk", () => {
    expect(() => toAmount(195.2 as unknown as string)).toThrow(/never a number/);
    expect(() => toAmount("-5")).toThrow();
    expect(() => toAmount("0.001")).toThrow(/more than zero/);
    expect(() => toAmount("1e5")).toThrow();
  });

  it("drops thousands commas and leading zeros", () => {
    expect(toAmount("285,000.00")).toBe("285000.00");
    expect(toAmount("007.5")).toBe("7.50");
  });
});
