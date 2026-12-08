// Shared, runtime-agnostic authentication and redirect security helpers.
// Safe to import in both client components and server handlers (no secrets or Node-only APIs).

const DEV_HTTP_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0"]);

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) return "Password must be at least 10 characters.";
  if (password.length > 128) return "Password must be at most 128 characters.";
  return null;
}

export function sanitizeInternalRedirect(
  raw: string | undefined | null,
  fallback = "/dashboard",
): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\r\n\0\\]/.test(trimmed)) return fallback;
  return trimmed;
}

export function validateAuthRedirectUrl(
  rawUrl: string,
  expectedPath: "/login" | "/reset-password",
  requestOrigin?: string | null,
): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid redirect URL.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Invalid redirect URL.");
  }

  const isLocalHttp = parsed.protocol === "http:" && DEV_HTTP_HOSTS.has(parsed.hostname);
  if (parsed.protocol !== "https:" && !isLocalHttp) {
    throw new Error("Redirect URL must use HTTPS.");
  }

  if (parsed.pathname !== expectedPath) {
    throw new Error("Invalid redirect destination.");
  }

  if (requestOrigin) {
    let expected: URL;
    try {
      expected = new URL(requestOrigin);
    } catch {
      throw new Error("Unable to verify request origin.");
    }
    if (parsed.host !== expected.host) {
      throw new Error("Redirect origin mismatch.");
    }
  }

  return `${parsed.origin}${expectedPath}`;
}

export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

export function isClientFetchError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (error instanceof Error) {
    return /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(
      error.message,
    );
  }
  return false;
}

export type AuthClientErrorStage = "server" | "browser-session";

export function formatClientAuthError(
  error: unknown,
  stage: AuthClientErrorStage,
  opts?: {
    browserConfigError?: string | null;
    supabaseOrigin?: string | null;
    fallback?: string;
  },
): string {
  if (stage === "browser-session" && opts?.browserConfigError) {
    return opts.browserConfigError;
  }

  if (isClientFetchError(error)) {
    if (stage === "server") {
      return "Could not reach the KeyVault authentication server. Check your connection or refresh the page and try again.";
    }
    const target = opts?.supabaseOrigin ? ` (${opts.supabaseOrigin})` : "";
    return `Signed in with the server, but your browser could not connect to the Supabase Auth service${target}. Verify VITE_SUPABASE_URL, ensure the Supabase project is active, and check for network blockers or CORS rules.`;
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return opts?.fallback ?? "Authentication failed.";
}
