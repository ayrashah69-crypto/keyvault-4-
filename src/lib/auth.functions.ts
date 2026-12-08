import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  admin,
  assertActiveUser,
  assertSafeAuthRedirect,
  publicAuthClient,
  rateLimit,
  verifyCaptcha,
} from "./security.server";

export const getPublicConfig = createServerFn({ method: "GET" }).handler(async () => {
  const {
    getPublicTurnstileConfig,
    getSupabaseConfigDiagnostics,
    getTurnstileSecretValidationIssue,
    isProductionEnv,
  } = await import("./env.server");
  const config = getPublicTurnstileConfig();
  if (!config.turnstileSecretConfigured && isProductionEnv()) {
    const diag = getSupabaseConfigDiagnostics();
    console.warn("[auth] Turnstile secret key missing or invalid", {
      stage: config.stage,
      turnstileSiteKeyConfigured: diag.turnstileSiteKeyConfigured,
      turnstileSecretKeyConfigured: diag.turnstileSecretKeyConfigured,
      issue: getTurnstileSecretValidationIssue(),
    });
  }
  return config;
});

const password = z.string().min(10, "Password must be at least 10 characters").max(128);

function isSupabaseServiceFailure(error: {
  message?: string | undefined;
  status?: number | undefined;
  code?: string | undefined;
}): boolean {
  const msg = (error.message ?? "").toLowerCase();
  const status = error.status ?? 0;
  return (
    status >= 500 ||
    status === 0 ||
    msg.includes("invalid api key") ||
    msg.includes("fetch failed") ||
    msg.includes("network") ||
    msg.includes("enotfound") ||
    msg.includes("econnrefused")
  );
}

export const registerFn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        username: z
          .string()
          .trim()
          .regex(/^[a-z0-9_]{3,24}$/i, "Username: 3–24 letters, numbers or _"),
        email: z.string().trim().email().max(254),
        password,
        acceptTerms: z.literal(true, { message: "You must accept the terms" }),
        captcha: z.string().optional(),
        redirectTo: z.string().url(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await rateLimit("register", 5, 3600);
    await verifyCaptcha(data.captcha);
    const safeRedirect = await assertSafeAuthRedirect(data.redirectTo, "/login");
    const username = data.username.toLowerCase();
    const email = data.email.toLowerCase();
    const db = await admin();
    const { data: taken, error: takenErr } = await db
      .from("profiles")
      .select("id")
      .eq("username", username)
      .maybeSingle();
    if (takenErr) {
      console.error("[registerFn] Username check failed", {
        code: takenErr.code,
        message: takenErr.message,
      });
      throw new Error("Service temporarily unavailable.");
    }
    if (taken) throw new Error("That username is taken.");
    // Only username goes into metadata; role is always assigned server-side as 'customer'.
    const { error } = await publicAuthClient().auth.signUp({
      email,
      password: data.password,
      options: { data: { username }, emailRedirectTo: safeRedirect },
    });
    if (error) {
      if (isSupabaseServiceFailure(error)) {
        console.error("[registerFn] Supabase Auth signUp service error", {
          status: error.status ?? null,
          code: error.code ?? null,
          message: error.message,
        });
        throw new Error("Service temporarily unavailable.");
      }
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const loginFn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        identifier: z.string().trim().min(3).max(254),
        password: z.string().min(1).max(128),
        captcha: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await rateLimit("login-ip", 20, 900);
    await rateLimit("login-id", 8, 900, data.identifier.toLowerCase());
    await verifyCaptcha(data.captcha);
    let email = data.identifier;
    if (!email.includes("@")) {
      const db = await admin();
      const { data: p, error: profLookupErr } = await db
        .from("profiles")
        .select("id")
        .eq("username", email.toLowerCase())
        .maybeSingle();
      if (profLookupErr) {
        console.error("[loginFn] Profile lookup failed", {
          code: profLookupErr.code,
          message: profLookupErr.message,
        });
        throw new Error("Service temporarily unavailable.");
      }
      if (p) {
        const { data: u, error: userErr } = await db.auth.admin.getUserById(p.id);
        if (userErr && userErr.status !== 404) {
          console.error("[loginFn] Admin user lookup failed", {
            status: userErr.status ?? null,
            code: userErr.code ?? null,
            message: userErr.message,
          });
          throw new Error("Service temporarily unavailable.");
        }
        email = u?.user?.email ?? "unknown@invalid.local";
      } else {
        email = "unknown@invalid.local";
      }
    }
    const { data: s, error } = await publicAuthClient().auth.signInWithPassword({
      email,
      password: data.password,
    });
    if (error || !s.session) {
      if (error && isSupabaseServiceFailure(error)) {
        console.error("[loginFn] Supabase Auth signInWithPassword service error", {
          status: error.status ?? null,
          code: error.code ?? null,
          message: error.message,
        });
        throw new Error("Service temporarily unavailable.");
      }
      if (error?.message.toLowerCase().includes("confirm"))
        throw new Error("Please verify your email first.");
      throw new Error("Invalid login details.");
    }
    const db = await admin();
    const { data: prof, error: profErr } = await db
      .from("profiles")
      .select("status")
      .eq("id", s.user.id)
      .maybeSingle();
    if (profErr) {
      console.error("[loginFn] Account status lookup failed", {
        code: profErr.code,
        message: profErr.message,
      });
      throw new Error("Service temporarily unavailable.");
    }
    if (prof?.status === "suspended") throw new Error("This account is suspended.");
    const { error: auditErr } = await db.rpc("write_audit", {
      _actor: s.user.id,
      _action: "auth.login",
      _type: "user",
      _id: s.user.id,
      _meta: {},
    });
    if (auditErr) {
      console.warn("[loginFn] write_audit failed", {
        code: auditErr.code,
        message: auditErr.message,
      });
    }
    return { access_token: s.session.access_token, refresh_token: s.session.refresh_token };
  });

export const forgotPasswordFn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        email: z.string().trim().email().max(254),
        captcha: z.string().optional(),
        redirectTo: z.string().url(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await rateLimit("reset", 5, 3600);
    await verifyCaptcha(data.captcha);
    const safeRedirect = await assertSafeAuthRedirect(data.redirectTo, "/reset-password");
    const { error } = await publicAuthClient().auth.resetPasswordForEmail(
      data.email.toLowerCase(),
      {
        redirectTo: safeRedirect,
      },
    );
    if (error && isSupabaseServiceFailure(error)) {
      console.error("[forgotPasswordFn] resetPasswordForEmail service error", {
        status: error.status ?? null,
        code: error.code ?? null,
        message: error.message,
      });
      throw new Error("Service temporarily unavailable.");
    }
    return { ok: true }; // same response whether or not the email exists
  });

export const verifyCurrentPasswordFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ currentPassword: z.string().min(1).max(128) }).parse(d))
  .handler(async ({ data, context }) => {
    await rateLimit("pw-reauth", 8, 900, context.userId);
    const db = await assertActiveUser(context.userId);
    const claimEmail = (context.claims as { email?: string }).email;
    const email =
      claimEmail || (await db.auth.admin.getUserById(context.userId)).data.user?.email || null;
    if (!email) throw new Error("Unable to verify account email.");
    const { error } = await publicAuthClient().auth.signInWithPassword({
      email,
      password: data.currentPassword,
    });
    if (error) throw new Error("Current password is incorrect.");
    await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "auth.reauthenticated",
      _type: "user",
      _id: context.userId,
      _meta: {},
    });
    return { ok: true };
  });

export const logPasswordChangedFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await rateLimit("pw-audit", 5, 900, context.userId);
    const db = await assertActiveUser(context.userId);
    await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "auth.password_changed",
      _type: "user",
      _id: context.userId,
      _meta: {},
    });
    return { ok: true };
  });
