import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { hasPublicSupabase, publicAuthClient } from "./security.server";

const PUBLIC_COLS = "id,name,slug,description,category,image_url,retail_paise";

async function stockMap(db: ReturnType<typeof publicAuthClient>) {
  const { data, error } = await db.rpc("product_stock");
  if (error) {
    console.error("product_stock lookup failed:", error.message);
    return new Map<string, number>();
  }
  return new Map((data ?? []).map((r) => [r.product_id, Number(r.available)]));
}

export const listProducts = createServerFn({ method: "GET" }).handler(async () => {
  if (!hasPublicSupabase()) return { products: [], error: "Catalog unavailable" };
  const db = publicAuthClient();
  const { data, error } = await db
    .from("products")
    .select(PUBLIC_COLS)
    .eq("active", true)
    .order("created_at", { ascending: false });
  if (error) {
    console.error(error);
    return { products: [], error: "Catalog unavailable" };
  }
  const stock = await stockMap(db);
  return {
    products: (data ?? []).map((p) => ({ ...p, stock: stock.get(p.id) ?? 0 })),
    error: null,
  };
});

export const getProduct = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().max(80) }).parse(d))
  .handler(async ({ data }) => {
    if (!hasPublicSupabase()) return null;
    const db = publicAuthClient();
    const { data: p } = await db
      .from("products")
      .select(PUBLIC_COLS)
      .eq("slug", data.slug)
      .eq("active", true)
      .maybeSingle();
    if (!p) return null;
    const stock = await stockMap(db);
    return { ...p, stock: stock.get(p.id) ?? 0 };
  });

export const listPlans = createServerFn({ method: "GET" }).handler(async () => {
  if (!hasPublicSupabase()) return [];
  const { data, error } = await publicAuthClient()
    .from("membership_plans")
    .select("id,name,price_paise,duration_days,discount_bps,max_bulk_qty,benefits")
    .eq("active", true)
    .order("sort_order");
  if (error) {
    console.error("listPlans failed:", error.message);
    return [];
  }
  return data ?? [];
});
