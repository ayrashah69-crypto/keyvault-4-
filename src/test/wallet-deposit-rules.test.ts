import { describe, expect, it } from "vitest";
import { inr, toPaise } from "@/lib/money";
import { DEPOSIT_MAX_PAISE, DEPOSIT_MIN_PAISE } from "@/lib/razorpay-signature";

describe("Wallet money parsing and deposit bounds", () => {
  it("converts rupee strings cleanly into integer paise without floating-point drift", () => {
    expect(toPaise("10")).toBe(1000);
    expect(toPaise("199.99")).toBe(19999);
    expect(toPaise("49.5")).toBe(4950);
    expect(toPaise("0.10")).toBe(10);
    expect(() => toPaise("-50")).toThrow(/valid amount/i);
    expect(() => toPaise("12.345")).toThrow(/valid amount/i);
    expect(() => toPaise("abc")).toThrow(/valid amount/i);
  });

  it("formats paise amounts into INR display strings", () => {
    expect(inr(undefined)).toBe("—");
    expect(inr(null)).toBe("—");
    expect(inr(1000)).toBe("₹10");
    expect(inr(19950)).toBe("₹199.5");
  });

  it("matches server deposit minimum and maximum bounds (₹10 to ₹1,00,000)", () => {
    expect(DEPOSIT_MIN_PAISE).toBe(1000);
    expect(DEPOSIT_MAX_PAISE).toBe(10_000_000);
  });
});
