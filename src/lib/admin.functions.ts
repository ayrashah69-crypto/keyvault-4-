import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  assertActiveUser,
  assertAdmin,
  constantTimeEqual,
  encryptKey,
  hashKey,
  rateLimit,
  safeError,
} from "./security.server";

export const claimFirstAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ bootstrapSecret: z.string().min(1).max(512) }).parse(d))
  .handler(async ({ data, context }) => {
    // SECURITY: ADMIN_BOOTSTRAP_SECRET MUST be set in the environment.
    // If it is absent, the endpoint is completely disabled — no one can claim admin
    // through this route until the owner sets the secret in their deployment.
    await rateLimit("claim-admin-user", 5, 3600, context.userId);
    await rateLimit("claim-admin-ip", 10, 3600);
    const { getAdminBootstrapSecret } = await import("./env.server");
    const configuredSecret = getAdminBootstrapSecret();
    if (!configuredSecret) {
      throw new Error(
        "Owner admin activation is disabled. Set the ADMIN_BOOTSTRAP_SECRET environment variable in your deployment before claiming admin.",
      );
    }
    const db = await assertActiveUser(context.userId);
    const { data: userRes, error: userErr } = await db.auth.admin.getUserById(context.userId);
    if (userErr || !userRes?.user?.email_confirmed_at) {
      throw new Error("A verified email address is required before claiming administrator access.");
    }
    if (!(await constantTimeEqual(data.bootstrapSecret, configuredSecret))) {
      await db.rpc("write_audit", {
        _actor: context.userId,
        _action: "auth.admin_claim_failed",
        _type: "user",
        _id: context.userId,
        _meta: {},
      });
      throw new Error("Invalid bootstrap secret.");
    }
    const { data: success, error } = await db.rpc("claim_first_admin", {
      _user: context.userId,
    });
    if (error) safeError(error);
    if (!success) throw new Error("An administrator account already exists. Bootstrap is locked.");
    return { ok: true };
  });

const audit = (
  db: Awaited<ReturnType<typeof assertAdmin>>,
  actor: string,
  action: string,
  type: string,
  id: string,
  meta = {},
) => db.rpc("write_audit", { _actor: actor, _action: action, _type: type, _id: id, _meta: meta });

export const adminStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const c = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
    const [
      users,
      resellers,
      orders,
      pendingDeposits,
      pendingMemberships,
      available,
      openTickets,
      paid,
    ] = await Promise.all([
      c(db.from("profiles").select("*", { count: "exact", head: true })),
      c(
        db
          .from("reseller_memberships")
          .select("*", { count: "exact", head: true })
          .eq("status", "active")
          .gt("expires_at", new Date().toISOString()),
      ),
      c(db.from("orders").select("*", { count: "exact", head: true }).eq("status", "paid")),
      c(
        db
          .from("deposit_requests")
          .select("*", { count: "exact", head: true })
          .eq("status", "pending"),
      ),
      c(
        db
          .from("reseller_memberships")
          .select("*", { count: "exact", head: true })
          .eq("status", "pending"),
      ),
      c(
        db
          .from("digital_keys")
          .select("*", { count: "exact", head: true })
          .eq("status", "available"),
      ),
      c(
        db
          .from("support_tickets")
          .select("*", { count: "exact", head: true })
          .neq("status", "closed"),
      ),
      db.from("orders").select("total_paise").eq("status", "paid").limit(10000),
    ]);
    if (paid.error) safeError(paid.error);
    const revenue = (paid.data ?? []).reduce((s, o) => s + o.total_paise, 0);
    return {
      users,
      resellers,
      orders,
      pendingDeposits,
      pendingMemberships,
      available,
      openTickets,
      revenue,
    };
  });

export const adminUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ q: z.string().max(60).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    let q = db
      .from("profiles")
      .select("id,username,status,created_at,wallet_accounts(balance_paise)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.q) q = q.ilike("username", `%${data.q.replace(/[%_]/g, "")}%`);
    const { data: rows, error } = await q;
    if (error) safeError(error);
    const ids = (rows ?? []).map((r) => r.id);
    const { data: roles } = ids.length
      ? await db.from("user_roles").select("user_id,role").in("user_id", ids)
      : { data: [] };
    return (rows ?? []).map((r) => ({
      ...r,
      roles: (roles ?? []).filter((x) => x.user_id === r.id).map((x) => x.role as string),
    }));
  });

export const setUserStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ userId: z.string().uuid(), status: z.enum(["active", "suspended"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    if (data.userId === context.userId) throw new Error("You can't change your own status.");
    const { error: statusErr } = await db
      .from("profiles")
      .update({ status: data.status })
      .eq("id", data.userId);
    if (statusErr) safeError(statusErr);
    if (data.status === "suspended") await db.auth.admin.signOut(data.userId).catch(() => null);
    await audit(db, context.userId, `user.${data.status}`, "user", data.userId);
    return { ok: true };
  });

export const adminMemberships = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data, error } = await db
      .from("reseller_memberships")
      .select(
        "id,status,price_paise,payment_reference,created_at,expires_at,profiles(username),membership_plans(name)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) safeError(error);
    return data ?? [];
  });

export const reviewMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["approve", "reject", "suspend", "revoke"]),
        note: z.string().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const { error } = await db.rpc("admin_review_membership", {
      _admin: context.userId,
      _id: data.id,
      _action: data.action,
      _note: data.note,
    });
    if (error) safeError(error);
    return { ok: true };
  });

export const adminPlans = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data, error } = await db.from("membership_plans").select("*").order("sort_order");
    if (error) safeError(error);
    return data ?? [];
  });

export const updatePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        price_paise: z.number().int().min(0).max(100000000),
        duration_days: z.number().int().min(1).max(3650),
        discount_bps: z.number().int().min(0).max(9000),
        max_bulk_qty: z.number().int().min(1).max(100),
        active: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const { id, ...rest } = data;
    const { error } = await db.from("membership_plans").update(rest).eq("id", id);
    if (error) safeError(error);
    await audit(db, context.userId, "plan.updated", "plan", id, rest);
    return { ok: true };
  });

export const adminProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const [
      { data: products, error: prodErr },
      { data: stock, error: stockErr },
      { data: nonAvailKeys, error: keyErr },
    ] = await Promise.all([
      db.from("products").select("*").order("created_at", { ascending: false }),
      db.rpc("product_stock"),
      db.from("digital_keys").select("product_id,status").neq("status", "available").limit(50000),
    ]);
    if (prodErr) safeError(prodErr);
    if (stockErr) safeError(stockErr);
    if (keyErr) safeError(keyErr);
    const counts: Record<string, Record<string, number>> = {};
    for (const row of stock ?? []) {
      (counts[row.product_id] ??= {})["available"] = Number(row.available);
    }
    for (const k of nonAvailKeys ?? []) {
      (counts[k.product_id] ??= {})[k.status] = ((counts[k.product_id] ?? {})[k.status] ?? 0) + 1;
    }
    return (products ?? []).map((p) => ({ ...p, counts: counts[p.id] ?? {} }));
  });

const productSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(120),
    slug: z.string().regex(/^[a-z0-9-]{2,80}$/, "Slug: lowercase letters, numbers, dashes"),
    description: z.string().max(4000).default(""),
    category: z.string().trim().min(1).max(60),
    image_url: z.string().url().max(500).nullable().default(null),
    retail_paise: z.number().int().positive(),
    wholesale_paise: z.number().int().positive(),
    min_resale_paise: z.number().int().positive().nullable().default(null),
    max_resale_paise: z.number().int().positive().nullable().default(null),
    active: z.boolean(),
  })
  .refine((p) => p.wholesale_paise <= p.retail_paise, "Wholesale must not exceed retail");

export const upsertProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => productSchema.parse(d))
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const { id, ...rest } = data;
    const res = id
      ? await db.from("products").update(rest).eq("id", id).select("id").single()
      : await db.from("products").insert(rest).select("id").single();
    if (res.error) safeError(res.error);
    await audit(
      db,
      context.userId,
      id ? "product.updated" : "product.created",
      "product",
      res.data!.id,
      { retail: rest.retail_paise, wholesale: rest.wholesale_paise, active: rest.active },
    );
    return { ok: true };
  });

/** Accepts raw lines; validates, de-duplicates (in batch and against inventory) and reports every outcome. */
export const importKeys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        productId: z.string().uuid(),
        keys: z.array(z.string().max(1024)).min(1).max(2000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const { data: product } = await db
      .from("products")
      .select("id,name")
      .eq("id", data.productId)
      .maybeSingle();
    if (!product) throw new Error("Product not found.");
    const lines = data.keys.map((k) => k.trim()).filter(Boolean);
    const invalid: string[] = [];
    const seen = new Set<string>();
    let duplicateInBatch = 0;
    for (const k of lines) {
      if (k.length < 4 || k.length > 512 || /\s/.test(k)) {
        invalid.push(k.length > 4 ? `••••${k.slice(-4)}` : "(too short)");
        continue;
      }
      if (seen.has(k)) {
        duplicateInBatch++;
        continue;
      }
      seen.add(k);
    }
    const candidates = await Promise.all(
      [...seen].map(async (k) => ({ k, hash: await hashKey(k) })),
    );
    const existing = new Set<string>();
    for (let i = 0; i < candidates.length; i += 200) {
      const { data: hit, error } = await db
        .from("digital_keys")
        .select("key_hash")
        .in(
          "key_hash",
          candidates.slice(i, i + 200).map((c) => c.hash),
        );
      if (error) safeError(error);
      (hit ?? []).forEach((h) => existing.add(h.key_hash));
    }
    const fresh = candidates.filter((c) => !existing.has(c.hash));
    const rows = await Promise.all(
      fresh.map(async ({ k, hash }) => ({
        product_id: data.productId,
        key_ciphertext: await encryptKey(k),
        key_hash: hash,
        key_hint: `••••${k.slice(-4)}`,
      })),
    );
    let added = 0;
    if (rows.length) {
      // ignoreDuplicates guards against a concurrent import of the same key; existing keys are never overwritten.
      const { data: inserted, error } = await db
        .from("digital_keys")
        .upsert(rows, { onConflict: "key_hash", ignoreDuplicates: true })
        .select("id");
      if (error) safeError(error);
      added = inserted?.length ?? 0;
    }
    const alreadyInInventory = existing.size + (rows.length - added);
    const result = {
      submitted: lines.length,
      added,
      duplicateInBatch,
      alreadyInInventory,
      failed: invalid.length,
      failedHints: invalid.slice(0, 20),
    };
    await audit(db, context.userId, "keys.imported", "product", data.productId, {
      ...result,
      failedHints: undefined,
    });
    return result;
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ productId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const [{ count: keys }, { count: sold }] = await Promise.all([
      db
        .from("digital_keys")
        .select("*", { count: "exact", head: true })
        .eq("product_id", data.productId),
      db
        .from("order_items")
        .select("*", { count: "exact", head: true })
        .eq("product_id", data.productId),
    ]);
    if ((keys ?? 0) > 0 || (sold ?? 0) > 0)
      throw new Error(
        "This product has keys or orders. Hide it from the marketplace instead of deleting.",
      );
    const { error } = await db.from("products").delete().eq("id", data.productId);
    if (error) safeError(error);
    await audit(db, context.userId, "product.deleted", "product", data.productId);
    return { ok: true };
  });

export const adminKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ productId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const { data: rows, error } = await db
      .from("digital_keys")
      .select("id,key_hint,status,sold_to,sold_at,created_at")
      .eq("product_id", data.productId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) safeError(error);
    return rows ?? [];
  });

export const revokeKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ keyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    // Only unsold keys can be withdrawn; sold keys stay with their buyer (refunds handle those).
    const { data: hit, error } = await db
      .from("digital_keys")
      .update({ status: "revoked" })
      .eq("id", data.keyId)
      .eq("status", "available")
      .select("id");
    if (error) safeError(error);
    if (!hit?.length) throw new Error("Only available (unsold) keys can be revoked.");
    await audit(db, context.userId, "key.revoked", "key", data.keyId);
    return { ok: true };
  });

export const adminOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data, error } = await db
      .from("orders")
      .select(
        "id,channel,status,total_paise,created_at,profiles(username),order_items(id,products(name))",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) safeError(error);
    return data ?? [];
  });

export const refundOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ orderId: z.string().uuid(), note: z.string().max(500).default("") }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const { error } = await db.rpc("admin_refund_order", {
      _admin: context.userId,
      _order: data.orderId,
      _note: data.note,
    });
    if (error?.message.includes("NOT_PENDING"))
      throw new Error(
        "Only paid orders can be refunded. This order was already refunded or isn't eligible.",
      );
    if (error) safeError(error);
    return { ok: true };
  });

export const adminDeposits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data, error } = await db
      .from("deposit_requests")
      .select(
        "id,amount_paise,reference,proof_path,status,admin_note,created_at,profiles(username)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) safeError(error);
    return data ?? [];
  });

export const reviewDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        approve: z.boolean(),
        note: z.string().trim().max(500).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    if (!data.approve && !data.note) {
      throw new Error("Please provide a rejection reason.");
    }
    const { error } = await db.rpc("admin_review_deposit", {
      _admin: context.userId,
      _id: data.id,
      _approve: data.approve,
      _note: data.note,
    });
    if (error) safeError(error);
    return { ok: true };
  });

export const adminTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data, error } = await db
      .from("wallet_transactions")
      .select("id,amount_paise,type,reference_id,balance_after_paise,created_at,profiles(username)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) safeError(error);
    return data ?? [];
  });

export const adminTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data, error } = await db
      .from("support_tickets")
      .select(
        "id,subject,status,updated_at,profiles(username),support_messages(id,body,is_staff,created_at)",
      )
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) safeError(error);
    return data ?? [];
  });

export const closeTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await assertAdmin(context.userId);
    const { error: closeErr } = await db
      .from("support_tickets")
      .update({ status: "closed", updated_at: new Date().toISOString() })
      .eq("id", data.id);
    if (closeErr) safeError(closeErr);
    await audit(db, context.userId, "ticket.closed", "ticket", data.id);
    return { ok: true };
  });

export const adminAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await assertAdmin(context.userId);
    const { data, error } = await db
      .from("audit_logs")
      .select("id,actor_id,action,resource_type,resource_id,meta,created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) safeError(error);
    return data ?? [];
  });
