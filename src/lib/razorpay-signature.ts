// Pure Web Crypto helpers for Razorpay signatures (Worker-safe, unit-tested).

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const RZP_ORDER_ID_RE = /^order_[A-Za-z0-9]{6,40}$/;
export const RZP_PAYMENT_ID_RE = /^pay_[A-Za-z0-9]{6,40}$/;
export const RZP_SIGNATURE_RE = /^[a-f0-9]{64}$/i;

/** Checkout callback signature: HMAC(order_id + "|" + payment_id, key_secret). */
export async function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string,
) {
  if (!RZP_SIGNATURE_RE.test(signature)) return false;
  return safeEqual(
    await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`),
    signature.toLowerCase(),
  );
}

/** Webhook signature: HMAC(raw_body, webhook_secret). */
export async function verifyWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string,
) {
  if (!RZP_SIGNATURE_RE.test(signature)) return false;
  return safeEqual(await hmacSha256Hex(webhookSecret, rawBody), signature.toLowerCase());
}

export const DEPOSIT_MIN_PAISE = 1000; // ₹10
export const DEPOSIT_MAX_PAISE = 10000000; // ₹1,00,000
