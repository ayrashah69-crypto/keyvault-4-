import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifySupabaseKey,
  getAdminBootstrapSecret,
  getDeploymentStage,
  getKeyEncryptionSecret,
  getPublicTurnstileConfig,
  getRazorpayCreds,
  getRazorpayWebhookSecret,
  getRuntimePlatform,
  getServerEnvReport,
  getSupabaseAdminEnv,
  getSupabaseConfigDiagnostics,
  getSupabasePublicEnv,
  getTurnstileEnv,
  getTurnstileSecretKey,
  getTurnstileValidationIssue,
  hasPublicSupabaseEnv,
  isProductionEnv,
} from "@/lib/env.server";
import { rateLimit, verifyCaptcha } from "@/lib/security.server";

const ENV_KEYS = [
  "NODE_ENV",
  "VERCEL",
  "VERCEL_ENV",
  "APPLET_ID",
  "CONTROL_PLANE_API_DIR",
  "K_SERVICE",
  "GOOGLE_RUNTIME",
  "SUPABASE_URL",
  "VITE_SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "KEY_ENCRYPTION_SECRET",
  "ADMIN_BOOTSTRAP_SECRET",
  "TURNSTILE_SITE_KEY",
  "VITE_TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
] as const;

const originalEnv: Record<string, string | undefined> = Object.fromEntries(
  ENV_KEYS.map((k) => [k, process.env[k]]),
);

afterEach(() => {
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    const val = originalEnv[key];
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
});

function makeFakeJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url");
  return `${header}.${payload}.fake_signature_do_not_use`;
}

describe("Server environment configuration", () => {
  it("resolves public Supabase env from SUPABASE_* and falls back to VITE_SUPABASE_*", () => {
    delete process.env["SUPABASE_URL"];
    delete process.env["SUPABASE_PUBLISHABLE_KEY"];
    process.env["VITE_SUPABASE_URL"] = "https://example.supabase.co";
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = "sb_publishable_test";

    expect(hasPublicSupabaseEnv()).toBe(true);
    expect(getSupabasePublicEnv()).toEqual({
      url: "https://example.supabase.co",
      publishableKey: "sb_publishable_test",
    });

    process.env["SUPABASE_URL"] = "https://server.supabase.co";
    process.env["SUPABASE_PUBLISHABLE_KEY"] = "sb_publishable_server";
    expect(getSupabasePublicEnv()).toEqual({
      url: "https://server.supabase.co",
      publishableKey: "sb_publishable_server",
    });
  });

  it("rejects invalid Supabase URLs, dashboard URLs, wrapping quotes, and privileged keys in public env", () => {
    delete process.env["SUPABASE_URL"];
    delete process.env["VITE_SUPABASE_URL"];
    delete process.env["SUPABASE_PUBLISHABLE_KEY"];
    delete process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

    expect(hasPublicSupabaseEnv()).toBe(false);
    expect(() => getSupabasePublicEnv()).toThrow(/Missing Supabase environment variable/);

    process.env["SUPABASE_URL"] = "not-a-valid-url";
    process.env["SUPABASE_PUBLISHABLE_KEY"] = "anon_key";
    expect(hasPublicSupabaseEnv()).toBe(false);
    expect(() => getSupabasePublicEnv()).toThrow(/Invalid Supabase URL/);

    process.env["SUPABASE_URL"] = "https://supabase.com/dashboard/project/abc";
    expect(hasPublicSupabaseEnv()).toBe(false);
    expect(() => getSupabasePublicEnv()).toThrow(/Invalid Supabase URL/);

    process.env["SUPABASE_URL"] = "https://example.supabase.co";
    process.env["SUPABASE_PUBLISHABLE_KEY"] = makeFakeJwt("service_role");
    expect(hasPublicSupabaseEnv()).toBe(false);
    expect(() => getSupabasePublicEnv()).toThrow(/privileged service-role or secret key/i);
  });

  it("requires SUPABASE_SERVICE_ROLE_KEY strictly (rejecting SUPABASE_SECRET_KEY and public keys)", () => {
    process.env["SUPABASE_URL"] = "https://example.supabase.co";
    delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    process.env["SUPABASE_SECRET_KEY"] = "sb_secret_wrong_var_name";

    expect(() => getSupabaseAdminEnv()).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);

    process.env["SUPABASE_SERVICE_ROLE_KEY"] = makeFakeJwt("anon");
    expect(() => getSupabaseAdminEnv()).toThrow(/received a public\/anon key/);

    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "sb_publishable_wrong_kind";
    expect(() => getSupabaseAdminEnv()).toThrow(/received a public\/anon key/);

    process.env["SUPABASE_SERVICE_ROLE_KEY"] = '"sb_secret_quoted"';
    expect(() => getSupabaseAdminEnv()).toThrow(/remove surrounding quotes/);

    const serviceJwt = makeFakeJwt("service_role");
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = serviceJwt;
    expect(getSupabaseAdminEnv()).toEqual({
      url: "https://example.supabase.co",
      serviceRoleKey: serviceJwt,
    });
  });

  it("enforces KEY_ENCRYPTION_SECRET presence and production minimum length", () => {
    delete process.env["KEY_ENCRYPTION_SECRET"];
    expect(() => getKeyEncryptionSecret()).toThrow(/KEY_ENCRYPTION_SECRET/);

    process.env["NODE_ENV"] = "production";
    process.env["KEY_ENCRYPTION_SECRET"] = "too-short";
    expect(() => getKeyEncryptionSecret()).toThrow(/at least 16 characters/);

    process.env["KEY_ENCRYPTION_SECRET"] = "this-is-a-strong-32-char-secret-key!";
    expect(getKeyEncryptionSecret()).toBe("this-is-a-strong-32-char-secret-key!");
  });

  it("makes Turnstile optional when missing in development/preview, enforces when configured, rejects invalid/identical keys, and fails closed in production", async () => {
    delete process.env["TURNSTILE_SITE_KEY"];
    delete process.env["VITE_TURNSTILE_SITE_KEY"];
    delete process.env["TURNSTILE_SECRET_KEY"];
    delete process.env["VERCEL"];
    delete process.env["VERCEL_ENV"];
    delete process.env["APPLET_ID"];
    delete process.env["CONTROL_PLANE_API_DIR"];
    delete process.env["K_SERVICE"];
    delete process.env["GOOGLE_RUNTIME"];
    process.env["NODE_ENV"] = "development";

    // 1. Missing both keys in development -> CAPTCHA is optional, no config error banner
    expect(getRuntimePlatform()).toBe("node");
    expect(getDeploymentStage()).toBe("development");
    expect(getTurnstileEnv()).toBeNull();
    expect(getPublicTurnstileConfig()).toEqual({
      turnstileSiteKey: null,
      turnstileSecretConfigured: false,
      turnstileConfigured: false,
      stage: "development",
      platform: "node",
      turnstileConfigError: null,
    });
    await expect(verifyCaptcha(undefined)).resolves.toBeUndefined();

    // 1b. Detects Google AI Studio preview runtime separately from Vercel; optional when missing
    process.env["APPLET_ID"] = "test-applet";
    expect(getRuntimePlatform()).toBe("aistudio");
    expect(getPublicTurnstileConfig().platform).toBe("aistudio");
    expect(getPublicTurnstileConfig().turnstileConfigError).toBeNull();
    await expect(verifyCaptcha(undefined)).resolves.toBeUndefined();
    delete process.env["APPLET_ID"];

    // 2. Reject silent fallback to legacy TURNSTILE_SITE_KEY
    process.env["TURNSTILE_SITE_KEY"] = "0x4AAAAAAA_legacy_site";
    process.env["TURNSTILE_SECRET_KEY"] = "0x4AAAAAAA_secret_key";
    expect(getTurnstileEnv()).toBeNull();
    expect(getTurnstileValidationIssue()).toMatch(/found legacy TURNSTILE_SITE_KEY/);
    expect(getPublicTurnstileConfig().turnstileSiteKey).toBeNull();
    delete process.env["TURNSTILE_SITE_KEY"];

    // 3. Missing secret key in preview (even when NODE_ENV=production) -> CAPTCHA is optional
    process.env["VERCEL"] = "1";
    process.env["VERCEL_ENV"] = "preview";
    process.env["NODE_ENV"] = "production";
    process.env["VITE_TURNSTILE_SITE_KEY"] = "0x4AAAAAAA_site_key";
    delete process.env["TURNSTILE_SECRET_KEY"];
    expect(getRuntimePlatform()).toBe("vercel");
    expect(getDeploymentStage()).toBe("preview");
    expect(isProductionEnv()).toBe(false);
    expect(getPublicTurnstileConfig()).toEqual({
      turnstileSiteKey: null,
      turnstileSecretConfigured: false,
      turnstileConfigured: false,
      stage: "preview",
      platform: "vercel",
      turnstileConfigError: null,
    });
    await expect(verifyCaptcha(undefined)).resolves.toBeUndefined();

    // 4. Missing site key in preview -> CAPTCHA is optional
    delete process.env["VITE_TURNSTILE_SITE_KEY"];
    process.env["TURNSTILE_SECRET_KEY"] = "0x4AAAAAAA_secret_key";
    expect(getPublicTurnstileConfig()).toEqual({
      turnstileSiteKey: null,
      turnstileSecretConfigured: true,
      turnstileConfigured: false,
      stage: "preview",
      platform: "vercel",
      turnstileConfigError: null,
    });
    await expect(verifyCaptcha(undefined)).resolves.toBeUndefined();

    // 5. Both valid keys in preview -> CAPTCHA is enforced
    process.env["VITE_TURNSTILE_SITE_KEY"] = "0x4AAAAAAA_site_key";
    process.env["TURNSTILE_SECRET_KEY"] = "0x4AAAAAAA_secret_key";
    expect(getPublicTurnstileConfig()).toEqual({
      turnstileSiteKey: "0x4AAAAAAA_site_key",
      turnstileSecretConfigured: true,
      turnstileConfigured: true,
      stage: "preview",
      platform: "vercel",
      turnstileConfigError: null,
    });
    await expect(verifyCaptcha(undefined)).rejects.toThrow(
      /Please complete the human verification/,
    );
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(verifyCaptcha("preview_tok")).resolves.toBeUndefined();

    // 6. Missing either/both keys in production -> ALWAYS fail closed without diagnostic leaks
    process.env["VERCEL_ENV"] = "production";
    delete process.env["VITE_TURNSTILE_SITE_KEY"];
    expect(getDeploymentStage()).toBe("production");
    expect(getPublicTurnstileConfig()).toEqual({
      turnstileSiteKey: null,
      turnstileSecretConfigured: true,
      turnstileConfigured: false,
      stage: "production",
      platform: "vercel",
      turnstileConfigError: null,
    });
    await expect(verifyCaptcha(undefined)).rejects.toThrow(/Human verification is not configured/);

    process.env["VITE_TURNSTILE_SITE_KEY"] = "0x4AAAAAAA_site_key";
    delete process.env["TURNSTILE_SECRET_KEY"];
    await expect(verifyCaptcha(undefined)).rejects.toThrow(/Human verification is not configured/);

    // 7. Quoted/malformed keys are rejected rather than sent to Cloudflare
    process.env["VITE_TURNSTILE_SITE_KEY"] = '"0x4AAAAAAA_site_key"';
    process.env["TURNSTILE_SECRET_KEY"] = "0x4AAAAAAA_secret_key";
    expect(getTurnstileEnv()).toBeNull();
    expect(getTurnstileValidationIssue()).toMatch(/surrounding quotes/);
    await expect(verifyCaptcha("tok")).rejects.toThrow(/Human verification is not configured/);

    // 8. Identical site & secret keys are rejected in development, preview, and production
    process.env["NODE_ENV"] = "development";
    delete process.env["VERCEL"];
    delete process.env["VERCEL_ENV"];
    process.env["VITE_TURNSTILE_SITE_KEY"] = "0x4AAAAAAA_same";
    process.env["TURNSTILE_SECRET_KEY"] = "0x4AAAAAAA_same";
    expect(getTurnstileEnv()).toBeNull();
    expect(getTurnstileSecretKey()).toBeNull();
    expect(getTurnstileValidationIssue()).toBe(
      "VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value.",
    );
    expect(getPublicTurnstileConfig().turnstileConfigError).toBe(
      "VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value.",
    );
    await expect(verifyCaptcha("any_tok")).rejects.toThrow(
      /VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value/,
    );

    // 9. Correct separate keys in development never leak TURNSTILE_SECRET_KEY and enforce verification
    process.env["VITE_TURNSTILE_SITE_KEY"] = "0x4AAAAAAA_site_key";
    process.env["TURNSTILE_SECRET_KEY"] = "0x4AAAAAAA_secret_key_never_expose";
    expect(getTurnstileSecretKey()).toBe("0x4AAAAAAA_secret_key_never_expose");
    expect(getTurnstileEnv()).toEqual({
      siteKey: "0x4AAAAAAA_site_key",
      secretKey: "0x4AAAAAAA_secret_key_never_expose",
    });
    expect(getTurnstileValidationIssue()).toBeNull();

    const publicCfg = getPublicTurnstileConfig();
    expect(publicCfg).toEqual({
      turnstileSiteKey: "0x4AAAAAAA_site_key",
      turnstileSecretConfigured: true,
      turnstileConfigured: true,
      stage: "development",
      platform: "node",
      turnstileConfigError: null,
    });
    expect(JSON.stringify(publicCfg)).not.toContain("0x4AAAAAAA_secret_key_never_expose");

    await expect(verifyCaptcha(undefined)).rejects.toThrow(
      /Please complete the human verification/,
    );

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(verifyCaptcha("valid_tok")).resolves.toBeUndefined();
    const [, reqInit] = fetchSpy.mock.calls[1]!;
    const form = reqInit?.body as FormData;
    expect(form.get("secret")).toBe("0x4AAAAAAA_secret_key_never_expose");
    expect(form.get("response")).toBe("valid_tok");
  });

  it("rejects invalid tokens, expired tokens, and unavailable Cloudflare verification in verifyCaptcha", async () => {
    process.env["NODE_ENV"] = "production";
    process.env["VERCEL_ENV"] = "production";
    process.env["VITE_TURNSTILE_SITE_KEY"] = "0x4AAAAAAA_site_key";
    process.env["TURNSTILE_SECRET_KEY"] = "0x4AAAAAAA_secret_key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    // Invalid CAPTCHA token
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(verifyCaptcha("invalid_tok")).rejects.toThrow(
      /Human verification failed or expired/,
    );

    // Expired or reused CAPTCHA token
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, "error-codes": ["timeout-or-duplicate"] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(verifyCaptcha("expired_tok")).rejects.toThrow(
      /Human verification failed or expired/,
    );

    // Cloudflare verification HTTP 503 unavailable
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Service Unavailable", { status: 503 }),
    );
    await expect(verifyCaptcha("tok_503")).rejects.toThrow(
      /Human verification could not be completed/,
    );

    // Cloudflare verification network outage
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("connect ETIMEDOUT"));
    await expect(verifyCaptcha("tok_net_err")).rejects.toThrow(
      /Human verification could not be completed/,
    );
  });

  it("reads optional Razorpay and bootstrap credentials safely", () => {
    delete process.env["RAZORPAY_KEY_ID"];
    delete process.env["RAZORPAY_KEY_SECRET"];
    delete process.env["RAZORPAY_WEBHOOK_SECRET"];
    delete process.env["ADMIN_BOOTSTRAP_SECRET"];

    expect(getRazorpayCreds()).toBeNull();
    expect(getRazorpayWebhookSecret()).toBeNull();
    expect(getAdminBootstrapSecret()).toBeNull();

    process.env["RAZORPAY_KEY_ID"] = "rzp_test_123";
    process.env["RAZORPAY_KEY_SECRET"] = "rzp_secret_123";
    process.env["RAZORPAY_WEBHOOK_SECRET"] = "whsec_123";
    process.env["ADMIN_BOOTSTRAP_SECRET"] = "boot_123";

    expect(getRazorpayCreds()).toEqual({ keyId: "rzp_test_123", keySecret: "rzp_secret_123" });
    expect(getRazorpayWebhookSecret()).toBe("whsec_123");
    expect(getAdminBootstrapSecret()).toBe("boot_123");
  });

  it("produces diagnostic env report without leaking secret values", () => {
    process.env["NODE_ENV"] = "production";
    process.env["VERCEL"] = "1";
    process.env["VERCEL_ENV"] = "production";
    process.env["SUPABASE_URL"] = "https://example.supabase.co";
    process.env["SUPABASE_PUBLISHABLE_KEY"] = makeFakeJwt("anon");
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = makeFakeJwt("service_role");
    process.env["KEY_ENCRYPTION_SECRET"] = "super_secret_encryption_value";
    delete process.env["TURNSTILE_SITE_KEY"];
    delete process.env["VITE_TURNSTILE_SITE_KEY"];
    delete process.env["TURNSTILE_SECRET_KEY"];

    const report = getServerEnvReport();
    const serialized = JSON.stringify(report);
    expect(report.ok).toBe(false);
    expect(report.platform).toBe("vercel");
    expect(report.environment).toBe("production");
    expect(report.missingRequired).toEqual(["VITE_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"]);
    expect(serialized).not.toContain("super_secret_encryption_value");
  });

  it("classifies Supabase key types and detects config mismatches without exposing secrets", () => {
    const anonJwt = makeFakeJwt("anon");
    const serviceJwt = makeFakeJwt("service_role");

    expect(classifySupabaseKey(undefined)).toBe("missing");
    expect(classifySupabaseKey("sb_secret_abc")).toBe("sb_secret");
    expect(classifySupabaseKey("sb_publishable_abc")).toBe("sb_publishable");
    expect(classifySupabaseKey(anonJwt)).toBe("anon_jwt");
    expect(classifySupabaseKey(serviceJwt)).toBe("service_role_jwt");

    process.env["SUPABASE_URL"] = "https://supabase.com/dashboard/project/abc";
    process.env["VITE_SUPABASE_URL"] = "https://abc.supabase.co";
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = `"${anonJwt}"`;
    process.env["SUPABASE_PUBLISHABLE_KEY"] = anonJwt;
    process.env["SUPABASE_SECRET_KEY"] = "sb_secret_wrong_var";

    const diag = getSupabaseConfigDiagnostics();
    const serialized = JSON.stringify(diag);
    expect(diag.isDashboardUrl).toBe(true);
    expect(diag.urlMismatch).toBe(true);
    expect(diag.hasWrappingQuotes).toBe(true);
    expect(diag.legacySecretKeyVarPresent).toBe(true);
    expect(serialized).not.toContain(anonJwt);
    expect(serialized).not.toContain(serviceJwt);
    expect(serialized).not.toContain("sb_secret_wrong_var");
  });

  it("logs safe diagnostics on rateLimit RPC errors without exposing credentials", async () => {
    const serviceJwt = makeFakeJwt("service_role");
    process.env["NODE_ENV"] = "production";
    process.env["SUPABASE_URL"] = "https://example.supabase.co";
    process.env["VITE_SUPABASE_URL"] = "https://example.supabase.co";
    process.env["SUPABASE_PUBLISHABLE_KEY"] = makeFakeJwt("anon");
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = serviceJwt;

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "PGRST202", message: "Could not find hit_rate_limit" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(rateLimit("login-ip", 20, 900, "127.0.0.1")).rejects.toThrow(
      "Service temporarily unavailable.",
    );
    expect(errSpy).toHaveBeenCalled();
    const logged = JSON.stringify(errSpy.mock.calls);
    expect(logged).toContain("hit_rate_limit");
    expect(logged).not.toContain(serviceJwt);
  });
});
