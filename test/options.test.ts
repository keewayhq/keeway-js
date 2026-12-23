import { describe, expect, it } from "vitest";
import { taglineFor } from "../src/constants";
import { clampHeight, resolveStyle } from "../src/options";

describe("resolveStyle", () => {
  it("uses the board B defaults", () => {
    expect(resolveStyle()).toEqual({ prefix: "Pay with", theme: "black", shape: "rect", height: 48, tagline: true });
  });

  it("accepts only the fixed prefixes", () => {
    expect(resolveStyle({ prefix: "Checkout with" }).prefix).toBe("Checkout with");
    expect(resolveStyle({ prefix: "buy with" }).prefix).toBe("Buy with");
    expect(resolveStyle({ prefix: "Free money with" }).prefix).toBe("Pay with");
    expect(resolveStyle({ prefix: "" }).prefix).toBe("Pay with");
  });

  it("falls back on unknown theme and shape", () => {
    expect(resolveStyle({ theme: "red", shape: "circle" })).toMatchObject({ theme: "black", shape: "rect" });
    expect(resolveStyle({ theme: "outline", shape: "pill" })).toMatchObject({ theme: "outline", shape: "pill" });
  });

  it("reads HTML attribute strings", () => {
    expect(resolveStyle({ height: "55", tagline: "false" })).toMatchObject({ height: 55, tagline: false });
    expect(resolveStyle({ tagline: "" }).tagline).toBe(true);
  });
});

describe("clampHeight", () => {
  it("keeps height between 40 and 55", () => {
    expect(clampHeight(10)).toBe(40);
    expect(clampHeight(99)).toBe(55);
    expect(clampHeight(44.6)).toBe(45);
    expect(clampHeight("abc")).toBe(48);
  });
});

describe("taglineFor", () => {
  it("builds the line from the methods switched on", () => {
    expect(taglineFor(["bank_transfer", "stablecoin"])).toBe("Naira or stablecoins");
    expect(taglineFor(["bank_transfer", "stablecoin", "keeway_balance"])).toBe("Naira, stablecoins or your Keeway balance");
    expect(taglineFor(["stablecoin"])).toBe("Stablecoins");
    expect(taglineFor(["unknown"])).toBe("Naira or stablecoins");
  });
});
