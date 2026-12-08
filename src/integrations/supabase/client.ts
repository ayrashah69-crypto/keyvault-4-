import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/intended-database.types";
import { brokeredPreviewStorage } from "./previewAuthStorage";

const FALLBACK_SUPABASE_URL = "https://yhvytkuxndszxuuncgky.supabase.co";
const FALLBACK_SUPABASE_PUBLISHABLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlodnl0a3V4bmRzenh1dW5jZ2t5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MjYyMDksImV4cCI6MjEwNzEwMjIwOX0.MSEMJ2sAAvEP74GYQCVhYvzC3CFL3-SsYb-5zPG_mxg";
const INVALID_PLACEHOLDER_URL = "https://invalid-supabase-config.localhost";
const INVALID_PLACEHOLDER_KEY = "invalid-publishable-key";

function hasWrappingQuotes(value: string): boolean {
  return (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  );
}

function isPrivilegedBrowserKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(base64);
    const payload = JSON.parse(json) as { role?: unknown };
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

export interface BrowserSupabaseConfig {
  url: string;
  publishableKey: string;
  origin: string | null;
  usingFallback: boolean;
  configError: string | null;
}

export function resolveBrowserSupabaseConfig(input: {
  rawUrl: unknown;
  rawKey: unknown;
  isProd: boolean;
  pageProtocol?: string;
}): BrowserSupabaseConfig {
  const urlVal = typeof input.rawUrl === "string" ? input.rawUrl.trim() : "";
  const keyVal = typeof input.rawKey === "string" ? input.rawKey.trim() : "";

  if (!urlVal || !keyVal) {
    if (input.isProd) {
      const missing = [
        ...(!urlVal ? ["VITE_SUPABASE_URL"] : []),
        ...(!keyVal ? ["VITE_SUPABASE_PUBLISHABLE_KEY"] : []),
      ];
      return {
        url: INVALID_PLACEHOLDER_URL,
        publishableKey: INVALID_PLACEHOLDER_KEY,
        origin: null,
        usingFallback: false,
        configError: `Missing Supabase browser environment variable(s): ${missing.join(", ")}. Set them in Vercel for this environment and redeploy.`,
      };
    }
    return {
      url: FALLBACK_SUPABASE_URL,
      publishableKey: FALLBACK_SUPABASE_PUBLISHABLE_KEY,
      origin: FALLBACK_SUPABASE_URL,
      usingFallback: true,
      configError: null,
    };
  }

  if (hasWrappingQuotes(urlVal)) {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError: "Invalid VITE_SUPABASE_URL: remove surrounding quotes and redeploy.",
    };
  }

  if (/\s/.test(urlVal)) {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError: "Invalid VITE_SUPABASE_URL: must not contain whitespace.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(urlVal);
  } catch {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError:
        "Invalid VITE_SUPABASE_URL: expected https://<project-ref>.supabase.co (without extra text).",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError: "Invalid VITE_SUPABASE_URL: must start with https://.",
    };
  }

  if (parsed.hostname === "supabase.com" && parsed.pathname.startsWith("/dashboard")) {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError:
        "Invalid VITE_SUPABASE_URL: received a Supabase dashboard URL instead of the project API URL (https://<project-ref>.supabase.co).",
    };
  }

  if (input.pageProtocol === "https:" && parsed.protocol !== "https:") {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError:
        "Invalid VITE_SUPABASE_URL: must use https:// when the app is served over HTTPS.",
    };
  }

  if (hasWrappingQuotes(keyVal)) {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError:
        "Invalid VITE_SUPABASE_PUBLISHABLE_KEY: remove surrounding quotes and redeploy.",
    };
  }

  if (/\s/.test(keyVal)) {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError: "Invalid VITE_SUPABASE_PUBLISHABLE_KEY: must not contain whitespace.",
    };
  }

  if (isPrivilegedBrowserKey(keyVal)) {
    return {
      url: INVALID_PLACEHOLDER_URL,
      publishableKey: INVALID_PLACEHOLDER_KEY,
      origin: null,
      usingFallback: false,
      configError:
        "Invalid VITE_SUPABASE_PUBLISHABLE_KEY: a privileged service-role or secret key must never be used in the browser.",
    };
  }

  return {
    url: parsed.origin,
    publishableKey: keyVal,
    origin: parsed.origin,
    usingFallback: false,
    configError: null,
  };
}

const resolvedConfig = resolveBrowserSupabaseConfig({
  rawUrl: import.meta.env["VITE_SUPABASE_URL"],
  rawKey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  isProd: Boolean(import.meta.env.PROD),
  pageProtocol: typeof window !== "undefined" ? window.location.protocol : undefined,
});

export function getSupabaseBrowserConfigError(): string | null {
  return resolvedConfig.configError;
}

export function getSupabaseBrowserOrigin(): string | null {
  return resolvedConfig.origin;
}

function createSafeBrowserFetch(): typeof fetch {
  return (input, init) => {
    if (resolvedConfig.configError) {
      return Promise.reject(new Error(resolvedConfig.configError));
    }
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    }
    if (
      resolvedConfig.publishableKey.startsWith("sb_publishable_") &&
      headers.get("Authorization") === `Bearer ${resolvedConfig.publishableKey}`
    ) {
      headers.delete("Authorization");
    }
    return fetch(input, { ...init, headers });
  };
}

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

export const supabase = createClient<Database>(resolvedConfig.url, resolvedConfig.publishableKey, {
  global: {
    fetch: createSafeBrowserFetch(),
  },
  auth: {
    storage: brokeredPreviewStorage(),
    persistSession: true,
    autoRefreshToken: true,
  },
});
