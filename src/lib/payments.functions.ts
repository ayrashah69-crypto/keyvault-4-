import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertActiveUser, assertAdmin, rateLimit, safeError } from "./security.server";
import { reconcileOrder, rzpCreds, rzpFetch } from "./razorpay.server";
import {
  DEPOSIT_MAX_PAISE,
  DEPOSIT_MIN_PAISE,
  RZP_ORDER_ID_RE,
  RZP_PAYMENT_ID_RE,
  RZP_SIGNATURE_RE,
  verifyCheckoutSignature,
} from "./razorpay-signature";

export const paymentConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const c = rzpCreds();
    // Key ID is publishable (needed by Checkout); the secret never leaves the server.
    return { enabled: !!c, keyId: c?.keyId ?? null };
  });

export const createRazorpayOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ amount_paise: z.number().int().min(DEPOSIT_MIN_PAISE).max(DEPOSIT_MAX_PAISE) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("rzp-order", 10, 3600, context.userId);
    const c = rzpCreds();
    if (!c) throw new Error("Online payments are not activated yet.");
    const db = await assertActiveUser(context.userId);
    const order = await rzpFetch<{ id: string; amount: number; currency?: string }>("/orders", {
      method: "POST",
      body: JSON.stringify({
        amount: data.amount_paise,
        currency: "INR",
        receipt: `dep_${Date.now()}`,
        notes: { user_id: context.userId, purpose: "deposit" },
      }),
    });
    if (!order?.id || !RZP_ORDER_ID_RE.test(order.id) || order.amount !== data.amount_paise) {
      throw new Error("Payment order mismatch. Please try again.");
    }
    const { error } = await db.from("payments").insert({
      user_id: context.userId,
      purpose: "deposit",
      provider: "razorpay",
      provider_ref: order.id,
      amount_paise: data.amount_paise,
    });
    if (error) safeError(error);
    await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "payment.created",
      _type: "payment",
      _id: order.id,
      _meta: { amount: data.amount_paise },
    });
    return { orderId: order.id, amount: data.amount_paise, keyId: c.keyId };
  });

export const verifyRazorpayPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        orderId: z.string().regex(RZP_ORDER_ID_RE),
        paymentId: z.string().regex(RZP_PAYMENT_ID_RE),
        signature: z.string().regex(RZP_SIGNATURE_RE),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("rzp-verify", 30, 3600, context.userId);
    const c = rzpCreds();
    if (!c) throw new Error("Online payments are not activated yet.");
    const db = await assertActiveUser(context.userId);
    const { data: p } = await db
      .from("payments")
      .select("user_id")
      .eq("provider", "razorpay")
      .eq("provider_ref", data.orderId)
      .maybeSingle();
    if (!p || p.user_id !== context.userId) throw new Error("Payment not found.");
    if (!(await verifyCheckoutSignature(data.orderId, data.paymentId, data.signature, c.keySecret)))
      throw new Error("Payment could not be verified.");
    // Signature alone is not trusted for crediting: confirm status with Razorpay.
    return { status: await reconcileOrder(data.orderId) };
  });

export const checkRazorpayOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().regex(RZP_ORDER_ID_RE) }).parse(d))
  .handler(async ({ data, context }) => {
    await rateLimit("rzp-check", 30, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    const { data: p } = await db
      .from("payments")
      .select("user_id")
      .eq("provider", "razorpay")
      .eq("provider_ref", data.orderId)
      .maybeSingle();
    if (!p || p.user_id !== context.userId) throw new Error("Payment not found.");
    return { status: await reconcileOrder(data.orderId) };
  });

export const myPayments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("payments")
      .select(
        "id,provider,provider_ref,provider_payment_id,amount_paise,status,failure_reason,created_at",
      )
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    return data ?? [];
  });

export const buyMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ planId: z.string().uuid(), idempotencyKey: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("membership-buy", 10, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    const { data: id, error } = await db.rpc("buy_membership_with_wallet", {
      _user: context.userId,
      _plan: data.planId,
      _idem: data.idempotencyKey,
    });
    if (error) safeError(error);
    return { membershipId: id as string };
  });

// ---------- Admin ----------
export const adminPayments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data } = await db
      .from("payments")
      .select(
        "id,provider,provider_ref,provider_payment_id,amount_paise,status,failure_reason,wallet_tx_id,created_at,updated_at,profiles(username)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    return data ?? [];
  });

export const adminReconcilePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const status = await reconcileOrder(data.orderId);
    await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "payment.reconciled",
      _type: "payment",
      _id: data.orderId,
      _meta: { status },
    });
    return { status };
  });
