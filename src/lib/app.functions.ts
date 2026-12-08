import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  computeWholesaleUnitPaise,
  isMembershipActive,
  RESELLER_REF_REGEX,
  validateResellerSellingPrice,
} from "./reseller-rules";
import {
  admin,
  assertActiveUser,
  decryptKey,
  rateLimit,
  safeError,
  verifyCaptcha,
} from "./security.server";

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        username: z
          .string()
          .trim()
          .toLowerCase()
          .regex(
            /^[a-z0-9_]{3,24}$/,
            "Username must be 3–24 lowercase letters, numbers, or underscores",
          ),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("profile-update", 5, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    const { error } = await db.rpc("update_username", {
      _user: context.userId,
      _new_username: data.username,
    });
    if (error) safeError(error);
    return { ok: true };
  });

export const getMe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId, claims } = context;
    await (await admin()).rpc("expire_user_memberships", { _user: userId });
    const [profile, roles, wallet, memberships] = await Promise.all([
      supabase.from("profiles").select("username,status,created_at").eq("id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase.from("wallet_accounts").select("balance_paise").eq("user_id", userId).maybeSingle(),
      supabase
        .from("reseller_memberships")
        .select(
          "id,status,starts_at,expires_at,price_paise,created_at,review_note,membership_plans(name,discount_bps,max_bulk_qty,benefits)",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ]);
    if (profile.error) safeError(profile.error);
    if (roles.error) safeError(roles.error);
    if (wallet.error) safeError(wallet.error);
    if (memberships.error) safeError(memberships.error);
    const r = (roles.data ?? []).map((x) => x.role);
    const active = (memberships.data ?? []).find((m) => isMembershipActive(m)) ?? null;
    return {
      userId,
      email: (claims as { email?: string }).email ?? "",
      username: profile.data?.username ?? "",
      status: profile.data?.status ?? "active",
      joined: profile.data?.created_at ?? null,
      isAdmin: r.includes("admin"),
      isReseller: r.includes("reseller") && !!active,
      balance: wallet.data?.balance_paise ?? 0,
      activeMembership: active,
      memberships: memberships.data ?? [],
    };
  });

export const myOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("orders")
      .select("id,channel,status,total_paise,created_at,order_items(id,unit_paise,products(name))")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) safeError(error);
    return data ?? [];
  });

export const revealOrderKeys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await rateLimit("reveal", 30, 600, context.userId);
    // RLS ensures only the owner can read the order; require server-confirmed payment.
    const { data: order } = await context.supabase
      .from("orders")
      .select("id,status,user_id,order_items(key_id)")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order || order.user_id !== context.userId) throw new Error("Order not found.");
    if (order.status !== "paid") throw new Error("Keys are only available for paid orders.");
    const ids = order.order_items.map((i) => i.key_id).filter((x): x is string => !!x);
    if (!ids.length) return [];
    const db = await assertActiveUser(context.userId);
    const { data: keys, error: keyErr } = await db
      .from("digital_keys")
      .select("id,key_ciphertext")
      .in("id", ids)
      .eq("sold_to", context.userId)
      .eq("status", "sold");
    if (keyErr) safeError(keyErr);
    await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "keys.revealed",
      _type: "order",
      _id: order.id,
      _meta: { count: keys?.length ?? 0 },
    });
    return Promise.all(
      (keys ?? []).map(async (k) => ({ id: k.id, value: await decryptKey(k.key_ciphertext) })),
    );
  });

export const myWallet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [tx, dep] = await Promise.all([
      context.supabase
        .from("wallet_transactions")
        .select("id,amount_paise,type,reference_id,balance_after_paise,created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(100),
      context.supabase
        .from("deposit_requests")
        .select("id,amount_paise,reference,proof_path,status,admin_note,created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (tx.error) safeError(tx.error);
    if (dep.error) safeError(dep.error);
    return { transactions: tx.data ?? [], deposits: dep.data ?? [] };
  });

export const createDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        amount_paise: z.number().int().min(1000).max(10000000),
        reference: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9-]{6,64}$/, "Reference: 6–64 letters/numbers"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("deposit", 5, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    const { error } = await db
      .from("deposit_requests")
      .insert({ user_id: context.userId, ...data });
    if (error) safeError(error);
    await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "deposit.requested",
      _type: "user",
      _id: context.userId,
      _meta: { amount: data.amount_paise },
    });
    return { ok: true };
  });

export const purchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        productId: z.string().uuid(),
        qty: z.number().int().min(1).max(100),
        idempotencyKey: z.string().uuid(),
        captcha: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("purchase", 15, 600, context.userId);
    await verifyCaptcha(data.captcha);
    const db = await assertActiveUser(context.userId);
    const { data: orderId, error } = await db.rpc("purchase_keys", {
      _user: context.userId,
      _product: data.productId,
      _qty: data.qty,
      _idem: data.idempotencyKey,
    });
    if (error) safeError(error);
    return { orderId: orderId as string };
  });

export const applyMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        planId: z.string().uuid(),
        paymentReference: z
          .string()
          .trim()
          .regex(RESELLER_REF_REGEX, "Reference: 6–64 letters/numbers"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("membership", 5, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    await db.rpc("expire_user_memberships", { _user: context.userId });
    const { data: plan } = await db
      .from("membership_plans")
      .select("price_paise")
      .eq("id", data.planId)
      .eq("active", true)
      .maybeSingle();
    if (!plan) throw new Error("Plan not available.");
    // Upgrade request: an active membership stays until admin approves the new one.
    const { error } = await db.from("reseller_memberships").insert({
      user_id: context.userId,
      plan_id: data.planId,
      price_paise: plan.price_paise,
      payment_reference: data.paymentReference,
    });
    if (error) {
      if (error.message.includes("one_open_membership"))
        throw new Error(
          "You already have a pending or active membership. Contact support to change plans.",
        );
      safeError(error);
    }
    await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "membership.requested",
      _type: "plan",
      _id: data.planId,
      _meta: {},
    });
    return { ok: true };
  });

// ---------- Reseller ----------
async function requireReseller(userId: string) {
  const db = await assertActiveUser(userId);
  const [{ data: m }, { data: role }] = await Promise.all([
    db.rpc("active_membership", { _user: userId }),
    db.rpc("has_role", { _user_id: userId, _role: "reseller" }),
  ]);
  if (!m?.id || !role) throw new Error("An active reseller membership is required.");
  const { data: plan, error } = await db
    .from("membership_plans")
    .select("name,discount_bps,max_bulk_qty")
    .eq("id", m.plan_id)
    .maybeSingle();
  if (error || !plan) throw new Error("Membership plan is unavailable.");
  return { db, plan };
}

export const resellerCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { db, plan } = await requireReseller(context.userId);
    const [{ data: products, error: prodErr }, { data: stock }, { data: pricing }] =
      await Promise.all([
        db
          .from("products")
          .select(
            "id,name,slug,category,retail_paise,wholesale_paise,min_resale_paise,max_resale_paise",
          )
          .eq("active", true)
          .order("name"),
        db.rpc("product_stock"),
        db
          .from("reseller_pricing")
          .select("product_id,selling_paise")
          .eq("user_id", context.userId),
      ]);
    if (prodErr) safeError(prodErr);
    const s = new Map((stock ?? []).map((r) => [r.product_id, Number(r.available)]));
    const pr = new Map((pricing ?? []).map((r) => [r.product_id, r.selling_paise]));
    return {
      plan,
      products: (products ?? []).map((p) => {
        const unit = computeWholesaleUnitPaise(p.wholesale_paise, plan.discount_bps);
        return {
          ...p,
          unit_paise: unit,
          stock: s.get(p.id) ?? 0,
          selling_paise: pr.get(p.id) ?? null,
        };
      }),
    };
  });

export const setSellingPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        productId: z.string().uuid(),
        selling_paise: z.number().int().positive().max(100000000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { db } = await requireReseller(context.userId);
    const { data: p } = await db
      .from("products")
      .select("wholesale_paise,min_resale_paise,max_resale_paise")
      .eq("id", data.productId)
      .eq("active", true)
      .maybeSingle();
    if (!p) throw new Error("Product not found.");
    const check = validateResellerSellingPrice({
      sellingPaise: data.selling_paise,
      wholesalePaise: p.wholesale_paise,
      minResalePaise: p.min_resale_paise,
      maxResalePaise: p.max_resale_paise,
    });
    if (!check.ok) throw new Error(check.reason);
    const { error } = await db.from("reseller_pricing").upsert({
      user_id: context.userId,
      product_id: data.productId,
      selling_paise: data.selling_paise,
      updated_at: new Date().toISOString(),
    });
    if (error) safeError(error);
    return { ok: true };
  });

// ---------- Support ----------
export const myTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("support_tickets")
      .select(
        "id,subject,status,created_at,updated_at,support_messages(id,body,is_staff,created_at)",
      )
      .eq("user_id", context.userId)
      .order("updated_at", { ascending: false });
    if (error) safeError(error);
    return data ?? [];
  });

export const createTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        subject: z.string().trim().min(3).max(140),
        body: z.string().trim().min(1).max(4000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("ticket", 5, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    const { data: t, error } = await db
      .from("support_tickets")
      .insert({ user_id: context.userId, subject: data.subject })
      .select("id")
      .single();
    if (error) safeError(error);
    const { error: msgErr } = await db
      .from("support_messages")
      .insert({ ticket_id: t!.id, author_id: context.userId, body: data.body });
    if (msgErr) safeError(msgErr);
    return { ok: true };
  });

export const replyTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ ticketId: z.string().uuid(), body: z.string().trim().min(1).max(4000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("ticket-msg", 30, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    const { data: isAdmin } = await db.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    const { data: t } = await db
      .from("support_tickets")
      .select("user_id,status")
      .eq("id", data.ticketId)
      .single();
    if (!t || (t.user_id !== context.userId && !isAdmin)) throw new Error("Ticket not found.");
    if (t.status === "closed") throw new Error("This ticket is closed.");
    const staff = !!isAdmin && t.user_id !== context.userId;
    const { error: msgErr } = await db.from("support_messages").insert({
      ticket_id: data.ticketId,
      author_id: context.userId,
      body: data.body,
      is_staff: staff,
    });
    if (msgErr) safeError(msgErr);
    const { error: updErr } = await db
      .from("support_tickets")
      .update({ status: staff ? "answered" : "open", updated_at: new Date().toISOString() })
      .eq("id", data.ticketId);
    if (updErr) safeError(updErr);
    return { ok: true };
  });
