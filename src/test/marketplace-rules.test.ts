import { describe, expect, it } from "vitest";
import {
  canPurchaseProduct,
  computeRetailTotalPaise,
  filterCatalogProducts,
  summarizeOrderItems,
} from "../lib/marketplace-rules";

const sampleProducts = [
  {
    id: "p1",
    name: "Steam Wallet 500 INR",
    slug: "steam-500",
    description: "Official India region voucher",
    category: "Gift Cards",
  },
  {
    id: "p2",
    name: "Xbox Game Pass Ultimate",
    slug: "xgp-ult",
    description: "1 month subscription",
    category: "Subscriptions",
  },
];

describe("marketplace rules", () => {
  it("filters products by search query and category", () => {
    expect(filterCatalogProducts(sampleProducts, "steam", "")).toHaveLength(1);
    expect(filterCatalogProducts(sampleProducts, "india", "")).toHaveLength(1);
    expect(filterCatalogProducts(sampleProducts, "", "Subscriptions")).toHaveLength(1);
    expect(filterCatalogProducts(sampleProducts, "steam", "Subscriptions")).toHaveLength(0);
  });

  it("computes retail totals and guards invalid quantity", () => {
    expect(computeRetailTotalPaise(50000, 3)).toBe(150000);
    expect(() => computeRetailTotalPaise(50000, 0)).toThrow(/between 1 and 100/);
    expect(() => computeRetailTotalPaise(0, 1)).toThrow(/Invalid unit price/);
  });

  it("enforces stock, balance, and active user guards", () => {
    expect(
      canPurchaseProduct({
        stock: 2,
        qty: 1,
        balancePaise: 50000,
        unitPaise: 49900,
        userStatus: "active",
      }),
    ).toEqual({ ok: true });
    expect(
      canPurchaseProduct({
        stock: 2,
        qty: 1,
        balancePaise: 50000,
        unitPaise: 49900,
        userStatus: "suspended",
      }),
    ).toEqual({ ok: false, reason: "Your account is suspended and cannot make purchases." });
    expect(canPurchaseProduct({ stock: 0, qty: 1, balancePaise: 50000, unitPaise: 49900 })).toEqual(
      { ok: false, reason: "Not enough stock available right now." },
    );
    expect(canPurchaseProduct({ stock: 5, qty: 1, balancePaise: 10000, unitPaise: 49900 })).toEqual(
      { ok: false, reason: "Insufficient wallet balance." },
    );
  });

  it("summarizes multi-product order items cleanly", () => {
    expect(summarizeOrderItems([])).toBe("—");
    expect(
      summarizeOrderItems([
        { unit_paise: 1000, products: { name: "Steam 500" } },
        { unit_paise: 1000, products: { name: "Steam 500" } },
        { unit_paise: 2000, products: { name: "Valorant 475" } },
      ]),
    ).toBe("2× Steam 500, 1× Valorant 475");
  });
});
