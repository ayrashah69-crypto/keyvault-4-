import { describe, expect, it } from "vitest";
import {
  computeWholesaleUnitPaise,
  daysRemaining,
  isMembershipActive,
  RESELLER_REF_REGEX,
  validateBulkQuantity,
  validateResellerSellingPrice,
} from "../lib/reseller-rules";

describe("reseller rules", () => {
  it("computes wholesale discounted unit price in paise", () => {
    expect(computeWholesaleUnitPaise(10000, 500)).toBe(9500);
    expect(computeWholesaleUnitPaise(9999, 1000)).toBe(9000);
    expect(() => computeWholesaleUnitPaise(0, 500)).toThrow(/Invalid wholesale/);
  });

  it("enforces min and max resale selling price bounds", () => {
    expect(
      validateResellerSellingPrice({
        sellingPaise: 12000,
        wholesalePaise: 10000,
        minResalePaise: 11000,
        maxResalePaise: 15000,
      }),
    ).toEqual({ ok: true });
    expect(
      validateResellerSellingPrice({
        sellingPaise: 10500,
        wholesalePaise: 10000,
        minResalePaise: 11000,
        maxResalePaise: 15000,
      }),
    ).toEqual({ ok: false, reason: "Price is below the allowed minimum." });
    expect(
      validateResellerSellingPrice({
        sellingPaise: 16000,
        wholesalePaise: 10000,
        minResalePaise: 11000,
        maxResalePaise: 15000,
      }),
    ).toEqual({ ok: false, reason: "Price is above the allowed maximum." });
  });

  it("detects active vs expired reseller memberships and calculates remaining days", () => {
    const now = Date.UTC(2026, 10, 29, 12, 0, 0);
    const future = new Date(now + 5 * 86_400_000).toISOString();
    const past = new Date(now - 3600_000).toISOString();
    expect(isMembershipActive({ status: "active", expires_at: future }, now)).toBe(true);
    expect(isMembershipActive({ status: "active", expires_at: past }, now)).toBe(false);
    expect(isMembershipActive({ status: "pending", expires_at: future }, now)).toBe(false);
    expect(daysRemaining(future, now)).toBe(5);
    expect(daysRemaining(past, now)).toBe(0);
  });

  it("validates bulk quantities against stock and plan maximums", () => {
    expect(validateBulkQuantity("5", 10, 20)).toEqual({ ok: true, qty: 5 });
    expect(validateBulkQuantity("0", 10, 20)).toEqual({
      ok: false,
      reason: "Quantity must be a whole number of at least 1.",
    });
    expect(validateBulkQuantity("25", 50, 20)).toEqual({
      ok: false,
      reason: "Your plan allows up to 20 keys per order.",
    });
    expect(validateBulkQuantity("8", 3, 20)).toEqual({
      ok: false,
      reason: "Only 3 keys currently in stock.",
    });
    expect(RESELLER_REF_REGEX.test("UTR123456")).toBe(true);
    expect(RESELLER_REF_REGEX.test("ab")).toBe(false);
  });
});
