import { createServerOnlyFn } from "@tanstack/react-start";
// Server-only helpers: captcha, rate limiting, key encryption, admin checks.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/intended-database.types";
import {
  getDeploymentStage,
  getKeyEncryptionSecret,
  getSupabaseConfigDiagnostics,
  getSupabasePublicEnv,
  getTurnstileEnv,
  getTurnstileInvalidConfigIssue,
  getTurnstileSecretKey,
  getTurnstileSiteKey,
  hasPublicSupabaseEnv,
  isProductionEnv,
} from "./env.server";
import { constantTimeEqual, validateAuthRedirectUrl } from "./auth-security";
import { decryptDigitalKey, encryptDigitalKey, hashDigitalKey } from "./crypto-keys";

export { constantTimeEqual };

export async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export function hasPublicSupabase() {
  return hasPublicSupabaseEnv();
}

/** Publishable-key client for server-side auth calls (no session persistence). */
export function publicAuthClient() {
  const { url, publishableKey: key } = getSupabasePublicEnv();
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
    global: {
      fetch: (input, init) => {
        const h = new Headers(
          typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
        );
        if (init?.headers) {
          new Headers(init.headers).forEach((value, name) => h.set(name, value));
        }
        if (
          (key.startsWith("sb_publishable_") || key.startsWith("sb_secret_")) &&
          h.get("Authorization") === `Bearer ${key}`
        ) {
          h.delete("Authorization");
        }
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export function captchaConfigured() {
  if (getDeploymentStage() === "production") {
    return Boolean(getTurnstileSecretKey() && getTurnstileSiteKey());
  }
  return Boolean(getTurnstileEnv());
}

/** Verifies a Turnstile token server-side using TURNSTILE_SECRET_KEY only. */
export async function verifyCaptcha(token: string | undefined) {
  const stage = getDeploymentStage();
  const diag = getSupabaseConfigDiagnostics();
  const invalidConfig = getTurnstileInvalidConfigIssue();

  // Never silently bypass identical or malformed Turnstile keys in any environment.
  if (invalidConfig) {
    console.warn("[captcha] Invalid Turnstile configuration", {
      stage,
      siteKeyConfigured: diag.turnstileSiteKeyConfigured,
      secretKeyConfigured: diag.turnstileSecretKeyConfigured,
      issue: invalidConfig,
    });
    if (stage === "production") {
      throw new Error(
        "Human verification is not configured. Please contact the site administrator.",
      );
    }
    throw new Error(invalidConfig);
  }

  const secretKey = getTurnstileSecretKey();
  const siteKey = getTurnstileSiteKey();

  if (stage === "production") {
    if (!secretKey || !siteKey) {
      console.warn("[captcha] Turnstile not configured in production", {
        stage,
        siteKeyConfigured: diag.turnstileSiteKeyConfigured,
        secretKeyConfigured: diag.turnstileSecretKeyConfigured,
      });
      throw new Error(
        "Human verification is not configured. Please contact the site administrator.",
      );
    }
  } else {
    // Development & Preview: Turnstile is optional when either key is missing/empty.
    // If a token was still submitted while TURNSTILE_SECRET_KEY is configured (e.g. build-time
    // VITE_TURNSTILE_SITE_KEY), verify it against Cloudflare rather than skipping verification.
    if (!secretKey) return;
    if (!siteKey && !token) return;
  }

  if (!token) throw new Error("Please complete the human verification.");
  const body = new FormData();
  body.append("secret", secretKey);
  body.append("response", token);
  const ip = await safeIp();
  if (ip) body.append("remoteip", ip);
  let res: Response;
  try {
    res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    console.error("[captcha] Turnstile siteverify request failed", {
      message: err instanceof Error ? err.message : "Unknown network error",
    });
    throw new Error("Human verification could not be completed. Please try again.");
  }
  if (!res.ok) {
    console.error("[captcha] Turnstile siteverify returned non-OK status", {
      status: res.status,
    });
    throw new Error("Human verification could not be completed. Please try again.");
  }
  const json = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
  if (!json.success) {
    console.warn("[captcha] Turnstile token rejected", {
      errorCodes: json["error-codes"] ?? [],
    });
    throw new Error("Human verification failed or expired. Please try again.");
  }
}

const safeIp = createServerOnlyFn(async () => {
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    return getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    return null;
  }
});

const getRequestOrigin = createServerOnlyFn(async (): Promise<string | null> => {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    if (!req) return null;
    const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || req.headers.get("host")?.trim();
    const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (host) {
      const proto = forwardedProto || new URL(req.url).protocol.replace(":", "");
      return `${proto}://${host}`;
    }
    return new URL(req.url).origin;
  } catch {
    return null;
  }
});

export async function assertSafeAuthRedirect(
  redirectTo: string,
  expectedPath: "/login" | "/reset-password",
): Promise<string> {
  const origin = await getRequestOrigin();
  return validateAuthRedirectUrl(redirectTo, expectedPath, origin);
}

export async function rateLimit(
  name: string,
  max: number,
  windowSeconds: number,
  subject?: string,
) {
  const db = await admin();
  const bucket = `${name}:${subject ?? (await safeIp()) ?? "unknown"}`;
  let data: boolean | null = null;
  let error: { code?: string; message: string; hint?: string; details?: string } | null = null;
  try {
    const res = await db.rpc("hit_rate_limit", {
      _bucket: bucket,
      _max: max,
      _window_seconds: windowSeconds,
    });
    data = res.data;
    error = res.error;
  } catch (err) {
    const diag = getSupabaseConfigDiagnostics();
    console.error("[rateLimit] Admin client initialization or RPC threw", {
      limiter: name,
      message: err instanceof Error ? err.message : "Unknown error",
      supabase: diag,
    });
    if (!isProductionEnv() && err instanceof Error) {
      throw err;
    }
    throw new Error("Service temporarily unavailable.");
  }
  if (error) {
    const diag = getSupabaseConfigDiagnostics();
    console.error("[rateLimit] hit_rate_limit RPC failed", {
      limiter: name,
      code: error.code ?? null,
      message: error.message,
      hint: error.hint ?? null,
      details: error.details ?? null,
      supabase: diag,
    });
    throw new Error("Service temporarily unavailable.");
  }
  if (!data) throw new Error("Too many attempts. Please wait a few minutes and try again.");
}

export async function assertActiveUser(userId: string) {
  const db = await admin();
  const { data, error } = await db.from("profiles").select("status").eq("id", userId).maybeSingle();
  if (error || !data) throw new Error("Account not found.");
  if (data.status !== "active") throw new Error("Your account is suspended.");
  return db;
}

export async function assertAdmin(userId: string) {
  const db = await assertActiveUser(userId);
  const { data } = await db.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Forbidden");
  return db;
}

// ---- Key encryption (AES-GCM, key derived from KEY_ENCRYPTION_SECRET) ----
export async function encryptKey(plain: string) {
  return encryptDigitalKey(plain, getKeyEncryptionSecret());
}

export async function decryptKey(enc: string) {
  return decryptDigitalKey(enc, getKeyEncryptionSecret());
}

export async function hashKey(plain: string) {
  return hashDigitalKey(plain, getKeyEncryptionSecret());
}

const KNOWN: Record<string, string> = {
  ACCOUNT_SUSPENDED: "Your account is suspended.",
  PRODUCT_UNAVAILABLE: "This product is not available.",
  QTY_NOT_ALLOWED: "That quantity isn't allowed for your account.",
  INSUFFICIENT_BALANCE: "Not enough wallet balance.",
  OUT_OF_STOCK: "Not enough keys in stock.",
  NOT_PENDING: "This request was already reviewed.",
  FORBIDDEN: "Forbidden",
  PLAN_UNAVAILABLE: "This plan is not available.",
  PENDING_APPLICATION:
    "You have a reseller application waiting for review. Wait for the admin's decision before buying a plan.",
  AMOUNT_MISMATCH: "Payment amount didn't match. Contact support.",
  PAYMENT_NOT_FOUND: "Payment not found.",
  INVALID_USERNAME: "Username must be 3–24 lowercase letters, numbers, or underscores.",
  USERNAME_TAKEN: "That username is already taken.",
};
/** Map DB errors to safe user messages; log the rest. */
export function safeError(e: { message?: string } | null | undefined): never {
  const msg = e?.message ?? "";
  const hit = Object.keys(KNOWN).find((k) => msg.includes(k));
  if (hit) throw new Error(KNOWN[hit]);
  if (msg.includes("duplicate key")) throw new Error("This entry already exists.");
  console.error(e);
  throw new Error("Something went wrong. Please try again.");
}
