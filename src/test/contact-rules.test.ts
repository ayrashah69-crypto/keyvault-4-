import { describe, expect, it } from "vitest";
import { contactSchema, selectFeaturedProducts } from "../lib/contact-rules";

describe("contact validation", () => {
  it("normalizes and accepts valid contact submissions", () => {
    const res = contactSchema.parse({
      name: "  Alex Gamer ",
      email: "  Alex@Example.COM ",
      message: "Hello, I have a question about reseller pricing plans.",
    });
    expect(res).toEqual({
      name: "Alex Gamer",
      email: "alex@example.com",
      message: "Hello, I have a question about reseller pricing plans.",
    });
  });

  it("rejects short messages and invalid emails", () => {
    expect(() =>
      contactSchema.parse({ name: "A", email: "bad-email", message: "too short" }),
    ).toThrow();
  });
});

describe("featured product selection", () => {
  it("prioritizes in-stock items and respects limit", () => {
    const products = [
      { id: "1", stock: 0 },
      { id: "2", stock: 4 },
      { id: "3", stock: 1 },
      { id: "4", stock: 0 },
    ];
    expect(selectFeaturedProducts(products, 3).map((p) => p.id)).toEqual(["2", "3", "1"]);
  });
});
