export type CatalogProductSummary = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: string;
  image_url: string | null;
  retail_paise: number;
  stock: number;
};

export type OrderItemSummaryInput = {
  unit_paise: number;
  products: { name: string } | null;
};

export function filterCatalogProducts<
  T extends Pick<CatalogProductSummary, "name" | "category" | "description">,
>(products: readonly T[], query: string, category: string): T[] {
  const q = query.trim().toLowerCase();
  const cat = category.trim();
  return products.filter((p) => {
    if (cat && p.category !== cat) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.description ?? "").toLowerCase().includes(q)
    );
  });
}

export function computeRetailTotalPaise(unitPaise: number, qty: number): number {
  if (!Number.isInteger(unitPaise) || unitPaise <= 0) throw new Error("Invalid unit price.");
  if (!Number.isInteger(qty) || qty < 1 || qty > 100)
    throw new Error("Quantity must be between 1 and 100.");
  return unitPaise * qty;
}

export function canPurchaseProduct(args: {
  stock: number;
  qty: number;
  balancePaise: number;
  unitPaise: number;
  userStatus?: string;
}): { ok: true } | { ok: false; reason: string } {
  if (args.userStatus === "suspended") {
    return { ok: false, reason: "Your account is suspended and cannot make purchases." };
  }
  if (!Number.isInteger(args.qty) || args.qty < 1 || args.qty > 100) {
    return { ok: false, reason: "Quantity must be between 1 and 100." };
  }
  if (args.stock <= 0 || args.qty > args.stock) {
    return { ok: false, reason: "Not enough stock available right now." };
  }
  const total = args.unitPaise * args.qty;
  if (args.balancePaise < total) {
    return { ok: false, reason: "Insufficient wallet balance." };
  }
  return { ok: true };
}

export function summarizeOrderItems(items: readonly OrderItemSummaryInput[]): string {
  if (!items.length) return "—";
  const counts = new Map<string, number>();
  for (const item of items) {
    const name = item.products?.name ?? "Digital key";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()].map(([name, count]) => `${count}× ${name}`).join(", ");
}
