export const RESELLER_REF_REGEX = /^[A-Za-z0-9-]{6,64}$/;

export function computeWholesaleUnitPaise(wholesalePaise: number, discountBps: number): number {
  if (!Number.isInteger(wholesalePaise) || wholesalePaise <= 0) {
    throw new Error("Invalid wholesale price.");
  }
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 10000) {
    throw new Error("Invalid discount basis points.");
  }
  return wholesalePaise - Math.floor((wholesalePaise * discountBps) / 10000);
}

export function validateResellerSellingPrice(args: {
  sellingPaise: number;
  wholesalePaise: number;
  minResalePaise: number | null;
  maxResalePaise: number | null;
}): { ok: true } | { ok: false; reason: string } {
  if (
    !Number.isInteger(args.sellingPaise) ||
    args.sellingPaise <= 0 ||
    args.sellingPaise > 100_000_000
  ) {
    return { ok: false, reason: "Enter a valid selling price." };
  }
  const min = args.minResalePaise ?? args.wholesalePaise;
  if (args.sellingPaise < min) {
    return { ok: false, reason: "Price is below the allowed minimum." };
  }
  if (args.maxResalePaise && args.sellingPaise > args.maxResalePaise) {
    return { ok: false, reason: "Price is above the allowed maximum." };
  }
  return { ok: true };
}

export function isMembershipActive(
  membership: { status: string; expires_at: string | null } | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!membership || membership.status !== "active" || !membership.expires_at) return false;
  const expiresMs = new Date(membership.expires_at).getTime();
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

export function daysRemaining(expiresAt: string | null | undefined, nowMs = Date.now()): number {
  if (!expiresAt) return 0;
  const expiresMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiresMs)) return 0;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 86_400_000));
}

export function validateBulkQuantity(
  rawQty: string | number,
  stock: number,
  maxBulkQty: number,
): { ok: true; qty: number } | { ok: false; reason: string } {
  const qty = typeof rawQty === "number" ? rawQty : Number(rawQty);
  if (!Number.isInteger(qty) || qty < 1) {
    return { ok: false, reason: "Quantity must be a whole number of at least 1." };
  }
  if (stock <= 0) {
    return { ok: false, reason: "This product is out of stock." };
  }
  if (qty > maxBulkQty) {
    return { ok: false, reason: `Your plan allows up to ${maxBulkQty} keys per order.` };
  }
  if (qty > stock) {
    return { ok: false, reason: `Only ${stock} key${stock === 1 ? "" : "s"} currently in stock.` };
  }
  return { ok: true, qty };
}
