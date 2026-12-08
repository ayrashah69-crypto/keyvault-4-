import { describe, it, expect } from "vitest";
import {
  hmacSha256Hex,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  DEPOSIT_MIN_PAISE,
  DEPOSIT_MAX_PAISE,
  RZP_ORDER_ID_RE,
  RZP_PAYMENT_ID_RE,
} from "@/lib/razorpay-signature";
import {
  findExactAuthorizedPayment,
  findExactCapturedPayment,
  findTerminalFailure,
} from "@/lib/razorpay-reconcile";

describe("Razorpay signatures", () => {
  it("accepts a correct checkout signature regardless of hex casing", async () => {
    const sig = await hmacSha256Hex("secret", "order_ABC123|pay_XYZ789");
    expect(await verifyCheckoutSignature("order_ABC123", "pay_XYZ789", sig, "secret")).toBe(true);
    expect(
      await verifyCheckoutSignature("order_ABC123", "pay_XYZ789", sig.toUpperCase(), "secret"),
    ).toBe(true);
  });

  it("rejects malformed or mismatched checkout signatures", async () => {
    const sig = await hmacSha256Hex("secret", "order_ABC123|pay_XYZ789");
    expect(await verifyCheckoutSignature("order_ABC123", "pay_OTHER1", sig, "secret")).toBe(false);
    expect(await verifyCheckoutSignature("order_ABC123", "pay_XYZ789", "not-hex", "secret")).toBe(
      false,
    );
  });

  it("rejects a tampered webhook body", async () => {
    const sig = await hmacSha256Hex("whsec", '{"amount":100}');
    expect(await verifyWebhookSignature('{"amount":100}', sig, "whsec")).toBe(true);
    expect(await verifyWebhookSignature('{"amount":999}', sig, "whsec")).toBe(false);
  });
});

describe("Razorpay order/payment IDs and deposit limits", () => {
  it("are ₹10 minimum and ₹1,00,000 maximum", () => {
    expect(DEPOSIT_MIN_PAISE).toBe(1000);
    expect(DEPOSIT_MAX_PAISE).toBe(10000000);
  });

  it("validates Razorpay ID formats", () => {
    expect(RZP_ORDER_ID_RE.test("order_ABC123xyz")).toBe(true);
    expect(RZP_ORDER_ID_RE.test("order_../../etc")).toBe(false);
    expect(RZP_PAYMENT_ID_RE.test("pay_XYZ789000")).toBe(true);
  });
});

describe("Razorpay reconciliation matching", () => {
  it("selects only captured INR payment matching the exact expected amount", () => {
    const wrongAmount = {
      id: "pay_1",
      order_id: "order_1",
      amount: 1000,
      currency: "INR",
      status: "captured",
    };
    const wrongCurrency = {
      id: "pay_2",
      order_id: "order_1",
      amount: 50000,
      currency: "USD",
      status: "captured",
    };
    const exact = {
      id: "pay_3",
      order_id: "order_1",
      amount: 50000,
      currency: "inr",
      status: "captured",
    };
    expect(findExactCapturedPayment([wrongAmount, wrongCurrency], 50000)).toBeUndefined();
    expect(findExactCapturedPayment([wrongAmount, exact], 50000)?.id).toBe("pay_3");
  });

  it("matches authorized INR payments for server-side capture", () => {
    const auth = {
      id: "pay_auth",
      order_id: "order_1",
      amount: 25000,
      currency: "INR",
      status: "authorized",
    };
    expect(findExactAuthorizedPayment([auth], 25000)?.id).toBe("pay_auth");
    expect(findExactAuthorizedPayment([auth], 10000)).toBeUndefined();
  });

  it("reports terminal failure only when all attempts have failed", () => {
    expect(
      findTerminalFailure([
        {
          id: "pay_1",
          order_id: "order_1",
          amount: 10000,
          currency: "INR",
          status: "failed",
          error_description: "Insufficient funds",
        },
        { id: "pay_2", order_id: "order_1", amount: 10000, currency: "INR", status: "created" },
      ]),
    ).toBeUndefined();
    expect(
      findTerminalFailure([
        {
          id: "pay_1",
          order_id: "order_1",
          amount: 10000,
          currency: "INR",
          status: "failed",
          error_description: "Card declined",
        },
      ])?.error_description,
    ).toBe("Card declined");
  });
});
