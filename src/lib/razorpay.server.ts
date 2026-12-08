// Server-only Razorpay API access. Credentials are read per call from env.
import { getRazorpayCreds } from "./env.server";
import {
  findExactAuthorizedPayment,
  findExactCapturedPayment,
  findTerminalFailure,
  type RzpPaymentEntity,
} from "./razorpay-reconcile";
import { RZP_ORDER_ID_RE } from "./razorpay-signature";
import { admin } from "./security.server";

export function rzpCreds() {
  return getRazorpayCreds();
}

export async function rzpFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const c = rzpCreds();
  if (!c) throw new Error("Online payments are not activated yet.");
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Basic ${btoa(`${c.keyId}:${c.keySecret}`)}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    console.error("Razorpay API error", res.status, await res.text().catch(() => ""));
    throw new Error("Payment provider is unavailable. Please try again.");
  }
  return res.json() as Promise<T>;
}

/**
 * Ask Razorpay for the truth about an order and settle it in the DB.
 * Wallet is credited only for a captured INR payment of the exact amount; idempotent.
 */
export async function reconcileOrder(
  orderRef: string,
): Promise<"succeeded" | "failed" | "pending"> {
  if (!RZP_ORDER_ID_RE.test(orderRef)) {
    throw new Error("Invalid Razorpay order reference.");
  }
  const db = await admin();
  const { data: p, error: lookupErr } = await db
    .from("payments")
    .select("amount_paise,status")
    .eq("provider", "razorpay")
    .eq("provider_ref", orderRef)
    .maybeSingle();
  if (lookupErr) {
    console.error("Payment lookup error:", lookupErr.message);
    throw new Error("Unable to verify payment status.");
  }
  if (!p) throw new Error("Payment not found.");
  if (p.status === "succeeded") return "succeeded";
  const list = await rzpFetch<{ items: RzpPaymentEntity[] }>(
    `/orders/${encodeURIComponent(orderRef)}/payments`,
  );
  const items = list.items ?? [];
  let captured = findExactCapturedPayment(items, p.amount_paise);
  const authorized = findExactAuthorizedPayment(items, p.amount_paise);
  if (!captured && authorized) {
    captured = await rzpFetch<RzpPaymentEntity>(
      `/payments/${encodeURIComponent(authorized.id)}/capture`,
      {
        method: "POST",
        body: JSON.stringify({ amount: authorized.amount, currency: "INR" }),
      },
    ).catch(() => undefined);
    if (
      !captured ||
      captured.status !== "captured" ||
      captured.currency.toUpperCase() !== "INR" ||
      captured.amount !== p.amount_paise
    ) {
      captured = undefined;
    }
  }
  if (captured) {
    const { error } = await db.rpc("settle_razorpay_payment", {
      _order_ref: orderRef,
      _payment_id: captured.id,
      _amount: captured.amount,
    });
    if (error) {
      console.error(error);
      throw new Error("Couldn't record the payment. Please contact support.");
    }
    return "succeeded";
  }
  const lastFailed = findTerminalFailure(items);
  if (lastFailed) {
    const { error: failErr } = await db.rpc("fail_razorpay_payment", {
      _order_ref: orderRef,
      _payment_id: lastFailed.id,
      _reason: lastFailed.error_description ?? "Payment failed",
    });
    if (failErr) console.error("fail_razorpay_payment error:", failErr.message);
    return "failed";
  }
  return "pending";
}
