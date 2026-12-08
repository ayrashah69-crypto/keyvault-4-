// Server-only environment variable reader and validator.
// Never import this module at the top level of client components, route files,
// or *.functions.ts files; load it inside server handlers or other *.server.ts modules.

export type DeploymentStage = "production" | "preview" | "development";

export function getDeploymentStage(): DeploymentStage {
  const vercelEnv = process.env["VERCEL_ENV"]?.trim().toLowerCase();
  if (vercelEnv === "production") return "production";
  if (vercelEnv === "preview") return "preview";
  if (vercelEnv === "development") return "development";
  return process.env["NODE_ENV"] === "production" ? "production" : "development";
}

export function isProductionEnv(): boolean {
  return getDeploymentStage() === "production";
}

export type RuntimePlatform = "vercel" | "aistudio" | "node";

export function isVercelEnv(): boolean {
  return Boolean(process.env["VERCEL"]);
}

export function getRuntimePlatform(): RuntimePlatform {
  if (isVercelEnv()) return "vercel";
  if (
    Boolean(process.env["APPLET_ID"]) ||
    Boolean(process.env["CONTROL_PLANE_API_DIR"]) ||
    (Boolean(process.env["K_SERVICE"]) && Boolean(process.env["GOOGLE_RUNTIME"]))
  ) {
    return "aistudio";
  }
  return "node";
}

function readTrimmed(name: string): string | undefined {
  const val = process.env[name]?.trim();
  return val ? val : undefined;
}

function hasWrappingQuotes(value: string): boolean {
  return (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  );
}

function isSupabaseDashboardUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.hostname === "supabase.com" && parsed.pathname.startsWith("/dashboard");
  } catch {
    return false;
  }
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export type SupabaseKeyKind =
  | "service_role_jwt"
  | "anon_jwt"
  | "sb_secret"
  | "sb_publishable"
  | "other_jwt"
  | "opaque"
  | "missing";

export function classifySupabaseKey(key: string | undefined): SupabaseKeyKind {
  if (!key) return "missing";
  if (key.startsWith("sb_secret_")) return "sb_secret";
  if (key.startsWith("sb_publishable_")) return "sb_publishable";
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const base64 = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
      const json = Buffer.from(base64, "base64").toString("utf8");
      const payload = JSON.parse(json) as { role?: unknown };
      if (payload.role === "service_role") return "service_role_jwt";
      if (payload.role === "anon") return "anon_jwt";
      return "other_jwt";
    } catch {
      return "opaque";
    }
  }
  return "opaque";
}

function isPublicSupabaseKeyKind(kind: SupabaseKeyKind): boolean {
  return kind === "anon_jwt" || kind === "sb_publishable";
}

function isPrivilegedSupabaseKeyKind(kind: SupabaseKeyKind): boolean {
  return kind === "service_role_jwt" || kind === "sb_secret";
}

export function hasPublicSupabaseEnv(): boolean {
  const url = readTrimmed("SUPABASE_URL") ?? readTrimmed("VITE_SUPABASE_URL");
  const key =
    readTrimmed("SUPABASE_PUBLISHABLE_KEY") ?? readTrimmed("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) return false;
  if (hasWrappingQuotes(url) || hasWrappingQuotes(key)) return false;
  if (!isValidHttpUrl(url) || isSupabaseDashboardUrl(url)) return false;
  if (isPrivilegedSupabaseKeyKind(classifySupabaseKey(key))) return false;
  return true;
}

export function getSupabasePublicEnv(): { url: string; publishableKey: string } {
  const url = readTrimmed("SUPABASE_URL") ?? readTrimmed("VITE_SUPABASE_URL");
  const publishableKey =
    readTrimmed("SUPABASE_PUBLISHABLE_KEY") ?? readTrimmed("VITE_SUPABASE_PUBLISHABLE_KEY");

  const missing = [
    ...(!url ? ["VITE_SUPABASE_URL"] : []),
    ...(!publishableKey ? ["VITE_SUPABASE_PUBLISHABLE_KEY"] : []),
  ];
  if (missing.length > 0) {
    throw new Error(
      `Missing Supabase environment variable(s): ${missing.join(", ")}. Configure them in your environment.`,
    );
  }
  if (hasWrappingQuotes(url!) || !isValidHttpUrl(url!) || isSupabaseDashboardUrl(url!)) {
    throw new Error(
      "Invalid Supabase URL: expected https://<project-ref>.supabase.co without surrounding quotes.",
    );
  }
  if (hasWrappingQuotes(publishableKey!)) {
    throw new Error("Invalid Supabase publishable key: remove surrounding quotes.");
  }
  if (isPrivilegedSupabaseKeyKind(classifySupabaseKey(publishableKey))) {
    throw new Error(
      "Invalid Supabase publishable key: a privileged service-role or secret key must never be used as a public key.",
    );
  }
  return { url: url!, publishableKey: publishableKey! };
}

export function getSupabaseAdminEnv(): { url: string; serviceRoleKey: string } {
  const url = readTrimmed("SUPABASE_URL") ?? readTrimmed("VITE_SUPABASE_URL");
  // Security: service-role key must NEVER fall back to any VITE_* or SUPABASE_SECRET_KEY alias.
  const serviceRoleKey = readTrimmed("SUPABASE_SERVICE_ROLE_KEY");

  const missing = [
    ...(!url ? ["VITE_SUPABASE_URL (or SUPABASE_URL)"] : []),
    ...(!serviceRoleKey ? ["SUPABASE_SERVICE_ROLE_KEY"] : []),
  ];
  if (missing.length > 0) {
    throw new Error(
      `Missing Supabase server environment variable(s): ${missing.join(", ")}. Configure them in your server environment.`,
    );
  }
  if (hasWrappingQuotes(url!) || !isValidHttpUrl(url!) || isSupabaseDashboardUrl(url!)) {
    throw new Error(
      "Invalid Supabase URL: expected https://<project-ref>.supabase.co without surrounding quotes.",
    );
  }
  if (hasWrappingQuotes(serviceRoleKey!)) {
    throw new Error("Invalid SUPABASE_SERVICE_ROLE_KEY: remove surrounding quotes.");
  }
  const keyKind = classifySupabaseKey(serviceRoleKey);
  if (isPublicSupabaseKeyKind(keyKind)) {
    throw new Error(
      "Invalid SUPABASE_SERVICE_ROLE_KEY: received a public/anon key; configure the server-only service_role or secret key.",
    );
  }
  return { url: url!, serviceRoleKey: serviceRoleKey! };
}

export function getKeyEncryptionSecret(): string {
  const secret = readTrimmed("KEY_ENCRYPTION_SECRET");
  if (!secret) {
    throw new Error("Key encryption is not configured (KEY_ENCRYPTION_SECRET is missing).");
  }
  if (hasWrappingQuotes(secret)) {
    throw new Error("Invalid KEY_ENCRYPTION_SECRET: remove surrounding quotes.");
  }
  if (isProductionEnv() && secret.length < 16) {
    throw new Error("KEY_ENCRYPTION_SECRET must be at least 16 characters in production.");
  }
  return secret;
}

function resolveTurnstileSiteKey(): {
  value: string | undefined;
  legacyValuePresent: boolean;
  conflict: boolean;
} {
  const viteSiteKey = readTrimmed("VITE_TURNSTILE_SITE_KEY");
  const legacySiteKey = readTrimmed("TURNSTILE_SITE_KEY");
  const conflict = Boolean(viteSiteKey && legacySiteKey && viteSiteKey !== legacySiteKey);
  return {
    value: viteSiteKey,
    legacyValuePresent: Boolean(legacySiteKey),
    conflict,
  };
}

export function getTurnstileSiteKey(): string | null {
  const site = resolveTurnstileSiteKey();
  if (!site.value) return null;
  if (hasWrappingQuotes(site.value) || /\s/.test(site.value)) return null;
  const secretKey = readTrimmed("TURNSTILE_SECRET_KEY");
  if (secretKey && site.value === secretKey) return null;
  return site.value;
}

export function getTurnstileInvalidConfigIssue(): string | null {
  const site = resolveTurnstileSiteKey();
  const secretKey = readTrimmed("TURNSTILE_SECRET_KEY");
  if (site.value && hasWrappingQuotes(site.value)) {
    return "Remove surrounding quotes from VITE_TURNSTILE_SITE_KEY.";
  }
  if (secretKey && hasWrappingQuotes(secretKey)) {
    return "Remove surrounding quotes from TURNSTILE_SECRET_KEY.";
  }
  if (site.value && /\s/.test(site.value)) {
    return "VITE_TURNSTILE_SITE_KEY must not contain whitespace.";
  }
  if (secretKey && /\s/.test(secretKey)) {
    return "TURNSTILE_SECRET_KEY must not contain whitespace.";
  }
  if (site.value && secretKey && site.value === secretKey) {
    return "VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value.";
  }
  if (site.conflict) {
    return "Conflicting values set for VITE_TURNSTILE_SITE_KEY and legacy TURNSTILE_SITE_KEY; remove TURNSTILE_SITE_KEY.";
  }
  return null;
}

export function getTurnstileSecretValidationIssue(): string | null {
  const site = resolveTurnstileSiteKey();
  const secretKey = readTrimmed("TURNSTILE_SECRET_KEY");
  if (!secretKey) return "Missing TURNSTILE_SECRET_KEY.";
  if (hasWrappingQuotes(secretKey)) {
    return "Remove surrounding quotes from TURNSTILE_SECRET_KEY.";
  }
  if (/\s/.test(secretKey)) {
    return "TURNSTILE_SECRET_KEY must not contain whitespace.";
  }
  if (site.value && site.value === secretKey) {
    return "VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value.";
  }
  return null;
}

export function getTurnstileSecretKey(): string | null {
  const secretKey = readTrimmed("TURNSTILE_SECRET_KEY");
  if (!secretKey) return null;
  if (hasWrappingQuotes(secretKey) || /\s/.test(secretKey)) return null;
  const site = resolveTurnstileSiteKey();
  if (site.value && site.value === secretKey) return null;
  return secretKey;
}

export function getTurnstileValidationIssue(): string | null {
  const site = resolveTurnstileSiteKey();
  const secretKey = readTrimmed("TURNSTILE_SECRET_KEY");
  if (!site.value && !secretKey) {
    if (site.legacyValuePresent) {
      return "Missing VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY (found legacy TURNSTILE_SITE_KEY; rename it to VITE_TURNSTILE_SITE_KEY).";
    }
    return "Missing VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY.";
  }
  if (!site.value) {
    if (site.legacyValuePresent) {
      return "Missing VITE_TURNSTILE_SITE_KEY (found legacy TURNSTILE_SITE_KEY; rename it to VITE_TURNSTILE_SITE_KEY).";
    }
    return "Missing VITE_TURNSTILE_SITE_KEY.";
  }
  if (!secretKey) return "Missing TURNSTILE_SECRET_KEY.";
  if (hasWrappingQuotes(site.value) || hasWrappingQuotes(secretKey)) {
    return "Remove surrounding quotes from Turnstile keys.";
  }
  if (/\s/.test(site.value) || /\s/.test(secretKey)) {
    return "Turnstile keys must not contain whitespace.";
  }
  if (site.value === secretKey) {
    return "VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value.";
  }
  if (site.conflict) {
    return "Conflicting values set for VITE_TURNSTILE_SITE_KEY and legacy TURNSTILE_SITE_KEY; remove TURNSTILE_SITE_KEY.";
  }
  return null;
}

export function getTurnstileEnv(): { siteKey: string; secretKey: string } | null {
  const site = resolveTurnstileSiteKey();
  const secretKey = getTurnstileSecretKey();
  if (!site.value || !secretKey) return null;
  if (hasWrappingQuotes(site.value) || /\s/.test(site.value)) return null;
  return { siteKey: site.value, secretKey };
}

export interface PublicTurnstileConfig {
  turnstileSiteKey: string | null;
  turnstileSecretConfigured: boolean;
  turnstileConfigured: boolean;
  stage: DeploymentStage;
  platform: RuntimePlatform;
  turnstileConfigError: string | null;
}

export function getPublicTurnstileConfig(): PublicTurnstileConfig {
  const stage = getDeploymentStage();
  const platform = getRuntimePlatform();
  const invalidIssue = getTurnstileInvalidConfigIssue();
  const secretConfigured = Boolean(getTurnstileSecretKey());
  const turnstile = getTurnstileEnv();
  return {
    turnstileSiteKey: turnstile?.siteKey ?? null,
    turnstileSecretConfigured: secretConfigured,
    turnstileConfigured: Boolean(turnstile),
    stage,
    platform,
    // In development and preview, missing keys disable Turnstile cleanly without an error banner;
    // only malformed/identical configurations report an error banner. Production never leaks diagnostics.
    turnstileConfigError: stage === "production" ? null : invalidIssue,
  };
}

export function getSupabaseConfigDiagnostics() {
  const serverUrl = readTrimmed("SUPABASE_URL");
  const viteUrl = readTrimmed("VITE_SUPABASE_URL");
  const effectiveUrl = serverUrl ?? viteUrl;
  const serviceKey = readTrimmed("SUPABASE_SERVICE_ROLE_KEY");
  const pubKey =
    readTrimmed("SUPABASE_PUBLISHABLE_KEY") ?? readTrimmed("VITE_SUPABASE_PUBLISHABLE_KEY");

  let effectiveHost: string | null = null;
  let isDashboardUrl = false;
  if (effectiveUrl) {
    try {
      const parsed = new URL(effectiveUrl);
      effectiveHost = parsed.host;
      isDashboardUrl = isSupabaseDashboardUrl(effectiveUrl);
    } catch {
      effectiveHost = "invalid-url";
    }
  }

  let urlMismatch = false;
  if (serverUrl && viteUrl) {
    try {
      urlMismatch = new URL(serverUrl).origin !== new URL(viteUrl).origin;
    } catch {
      urlMismatch = true;
    }
  }

  const turnstileSite = resolveTurnstileSiteKey();
  const turnstileSecret = readTrimmed("TURNSTILE_SECRET_KEY");

  const hasQuotes = [
    serverUrl,
    viteUrl,
    serviceKey,
    pubKey,
    turnstileSite.value,
    turnstileSecret,
  ].some((v) => v !== undefined && hasWrappingQuotes(v));

  return {
    urlSource: serverUrl ? "SUPABASE_URL" : viteUrl ? "VITE_SUPABASE_URL" : "missing",
    effectiveHost,
    isDashboardUrl,
    urlMismatch,
    hasWrappingQuotes: hasQuotes,
    serviceKeyKind: classifySupabaseKey(serviceKey),
    publishableKeyKind: classifySupabaseKey(pubKey),
    legacySecretKeyVarPresent: Boolean(readTrimmed("SUPABASE_SECRET_KEY")),
    turnstileSiteKeyConfigured: Boolean(turnstileSite.value),
    turnstileSiteKeySource: turnstileSite.value ? "VITE_TURNSTILE_SITE_KEY" : "missing",
    legacyTurnstileSiteKeyPresent: turnstileSite.legacyValuePresent,
    turnstileSiteKeyConflict: turnstileSite.conflict,
    turnstileSecretKeyConfigured: Boolean(turnstileSecret),
  };
}

export function getRazorpayCreds(): { keyId: string; keySecret: string } | null {
  const keyId = readTrimmed("RAZORPAY_KEY_ID");
  const keySecret = readTrimmed("RAZORPAY_KEY_SECRET");
  return keyId && keySecret ? { keyId, keySecret } : null;
}

export function getRazorpayWebhookSecret(): string | null {
  return readTrimmed("RAZORPAY_WEBHOOK_SECRET") ?? null;
}

export function getAdminBootstrapSecret(): string | null {
  return readTrimmed("ADMIN_BOOTSTRAP_SECRET") ?? null;
}

export interface ServerEnvReport {
  ok: boolean;
  environment: DeploymentStage;
  platform: RuntimePlatform;
  missingRequired: string[];
  missingOptional: string[];
  invalid: string[];
}

export function getServerEnvReport(): ServerEnvReport {
  const missingRequired: string[] = [];
  const missingOptional: string[] = [];
  const invalid: string[] = [];

  const supaUrl = readTrimmed("SUPABASE_URL") ?? readTrimmed("VITE_SUPABASE_URL");
  const supaPub =
    readTrimmed("SUPABASE_PUBLISHABLE_KEY") ?? readTrimmed("VITE_SUPABASE_PUBLISHABLE_KEY");
  const supaService = readTrimmed("SUPABASE_SERVICE_ROLE_KEY");
  const encSecret = readTrimmed("KEY_ENCRYPTION_SECRET");

  if (!supaUrl) missingRequired.push("VITE_SUPABASE_URL");
  else if (
    hasWrappingQuotes(supaUrl) ||
    !isValidHttpUrl(supaUrl) ||
    isSupabaseDashboardUrl(supaUrl)
  ) {
    invalid.push("VITE_SUPABASE_URL");
  }

  if (!supaPub) missingRequired.push("VITE_SUPABASE_PUBLISHABLE_KEY");
  else if (
    hasWrappingQuotes(supaPub) ||
    isPrivilegedSupabaseKeyKind(classifySupabaseKey(supaPub))
  ) {
    invalid.push("VITE_SUPABASE_PUBLISHABLE_KEY");
  }

  if (!supaService) missingRequired.push("SUPABASE_SERVICE_ROLE_KEY");
  else if (
    hasWrappingQuotes(supaService) ||
    isPublicSupabaseKeyKind(classifySupabaseKey(supaService))
  ) {
    invalid.push("SUPABASE_SERVICE_ROLE_KEY");
  }

  if (!encSecret) missingRequired.push("KEY_ENCRYPTION_SECRET");
  else if (hasWrappingQuotes(encSecret) || (isProductionEnv() && encSecret.length < 16)) {
    invalid.push("KEY_ENCRYPTION_SECRET");
  }

  const turnstileSite = resolveTurnstileSiteKey();
  const turnstileSecret = readTrimmed("TURNSTILE_SECRET_KEY");
  const strictTurnstile = isProductionEnv();
  if (!turnstileSite.value) {
    (strictTurnstile ? missingRequired : missingOptional).push("VITE_TURNSTILE_SITE_KEY");
  } else if (hasWrappingQuotes(turnstileSite.value) || /\s/.test(turnstileSite.value)) {
    invalid.push("VITE_TURNSTILE_SITE_KEY");
  }

  if (!turnstileSecret) {
    (strictTurnstile ? missingRequired : missingOptional).push("TURNSTILE_SECRET_KEY");
  } else if (hasWrappingQuotes(turnstileSecret) || /\s/.test(turnstileSecret)) {
    invalid.push("TURNSTILE_SECRET_KEY");
  }

  if (turnstileSite.value && turnstileSecret && turnstileSite.value === turnstileSecret) {
    invalid.push("VITE_TURNSTILE_SITE_KEY");
    invalid.push("TURNSTILE_SECRET_KEY");
  }

  if (!readTrimmed("RAZORPAY_KEY_ID")) missingOptional.push("RAZORPAY_KEY_ID");
  if (!readTrimmed("RAZORPAY_KEY_SECRET")) missingOptional.push("RAZORPAY_KEY_SECRET");
  if (!readTrimmed("RAZORPAY_WEBHOOK_SECRET")) missingOptional.push("RAZORPAY_WEBHOOK_SECRET");

  return {
    ok: missingRequired.length === 0 && invalid.length === 0,
    environment: getDeploymentStage(),
    platform: getRuntimePlatform(),
    missingRequired,
    missingOptional,
    invalid,
  };
}
