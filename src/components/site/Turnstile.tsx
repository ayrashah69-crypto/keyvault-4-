import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPublicConfig } from "@/lib/auth.functions";
import { SetupNotice } from "./Layout";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, o: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SCRIPT_LOAD_TIMEOUT_MS = 10_000;

let scriptPromise: Promise<void> | null = null;

export function resetTurnstileScriptLoaderForTests() {
  scriptPromise = null;
}

function loadScript() {
  if (typeof window !== "undefined" && window.turnstile) {
    return Promise.resolve();
  }
  scriptPromise ??= new Promise((res, rej) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]',
    );
    const s = existing ?? document.createElement("script");
    let settled = false;

    const cleanup = (timer: ReturnType<typeof setTimeout>) => {
      clearTimeout(timer);
      s.removeEventListener("load", onLoad);
      s.removeEventListener("error", onError);
    };

    const fail = (reason: string, timer: ReturnType<typeof setTimeout>) => {
      if (settled) return;
      settled = true;
      cleanup(timer);
      scriptPromise = null;
      if (!existing) s.remove();
      rej(new Error(reason));
    };

    const timer = setTimeout(() => fail("captcha load timed out", timer), SCRIPT_LOAD_TIMEOUT_MS);

    const onLoad = () => {
      if (settled) return;
      if (!window.turnstile) {
        fail("captcha script loaded without turnstile API", timer);
        return;
      }
      settled = true;
      cleanup(timer);
      res();
    };

    const onError = () => fail("captcha load failed", timer);

    s.addEventListener("load", onLoad);
    s.addEventListener("error", onError);

    if (!existing) {
      s.src = TURNSTILE_SCRIPT_SRC;
      s.async = true;
      s.defer = true;
      document.head.appendChild(s);
    }
  });
  return scriptPromise;
}

type WidgetStatus = "loading" | "ready" | "verified" | "expired" | "timeout" | "error";

function describeTurnstileError(
  code: string | null,
  stage: "production" | "preview" | "development",
): string {
  const isNonProd = stage !== "production";
  if (code === "110200") {
    if (isNonProd && typeof window !== "undefined") {
      return `Cloudflare Turnstile rejected this hostname (${window.location.hostname}). Add this domain in Cloudflare Turnstile Hostname Management.`;
    }
    return "Human verification could not connect for this domain. Please retry or contact support.";
  }
  if (code === "110100" || code === "110110") {
    return isNonProd
      ? "Cloudflare Turnstile rejected VITE_TURNSTILE_SITE_KEY as invalid."
      : "Human verification is temporarily unavailable. Please contact support.";
  }
  return "Human verification could not connect. Check script blockers or network and retry.";
}

function readClientTurnstileSiteKey(): { key: string | null; error: string | null } {
  const raw = import.meta.env["VITE_TURNSTILE_SITE_KEY"];
  if (typeof raw !== "string") return { key: null, error: null };
  const val = raw.trim();
  if (!val) return { key: null, error: null };
  if (
    val.length >= 2 &&
    ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
  ) {
    return { key: null, error: "Remove surrounding quotes from VITE_TURNSTILE_SITE_KEY." };
  }
  if (/\s/.test(val)) {
    return { key: null, error: "VITE_TURNSTILE_SITE_KEY must not contain whitespace." };
  }
  return { key: val, error: null };
}

/** Renders Cloudflare Turnstile when configured. `resetKey` changes force a fresh token (tokens are single-use). */
export function Turnstile({
  onToken,
  resetKey = 0,
}: {
  onToken: (t: string | undefined) => void;
  resetKey?: number;
}) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["public-config"],
    queryFn: () => getPublicConfig(),
    staleTime: Infinity,
  });
  const ref = useRef<HTMLDivElement>(null);
  const idRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  const [retryCount, setRetryCount] = useState(0);
  const [status, setStatus] = useState<WidgetStatus>("loading");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [scriptFailed, setScriptFailed] = useState(false);

  const clientSite = readClientTurnstileSiteKey();
  const siteKey = clientSite.key ?? data?.turnstileSiteKey ?? null;
  const secretConfigured = Boolean(
    data?.turnstileSecretConfigured ?? data?.turnstileConfigured ?? false,
  );
  const stage = data?.stage ?? "production";
  const readyToRender = Boolean(siteKey && secretConfigured && !clientSite.error);

  useEffect(() => {
    if (!readyToRender || !siteKey || !ref.current) return;
    let cancelled = false;
    setScriptFailed(false);
    setErrorCode(null);
    setStatus("loading");
    onTokenRef.current(undefined);

    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        setStatus("ready");
        idRef.current = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          theme: "dark",
          callback: (token: string) => {
            if (cancelled) return;
            setErrorCode(null);
            setStatus("verified");
            onTokenRef.current(token);
          },
          "expired-callback": () => {
            if (cancelled) return;
            setStatus("expired");
            onTokenRef.current(undefined);
          },
          "timeout-callback": () => {
            if (cancelled) return;
            setStatus("timeout");
            onTokenRef.current(undefined);
          },
          "error-callback": (code?: string | number) => {
            if (cancelled) return;
            setErrorCode(code !== undefined && code !== null ? String(code) : null);
            setStatus("error");
            onTokenRef.current(undefined);
          },
        });
      })
      .catch(() => {
        if (cancelled) return;
        setScriptFailed(true);
        setStatus("error");
        onTokenRef.current(undefined);
      });

    return () => {
      cancelled = true;
      if (idRef.current && window.turnstile) {
        try {
          window.turnstile.remove(idRef.current);
        } catch {
          // Ignore cleanup errors if the container was already removed.
        }
      }
      idRef.current = null;
    };
  }, [readyToRender, siteKey, resetKey, retryCount]);

  if (isLoading) return <div className="h-16 animate-pulse rounded-lg bg-muted" />;

  if (isError || !data) {
    return (
      <SetupNotice>
        <div className="flex flex-col gap-2">
          <span>Could not verify human-verification configuration. Please reload and retry.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="w-fit rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary"
          >
            Retry
          </button>
        </div>
      </SetupNotice>
    );
  }

  if (!readyToRender) {
    if (stage === "production") {
      return (
        <SetupNotice>
          Human verification is temporarily unavailable. Please try again later or contact support.
        </SetupNotice>
      );
    }
    const invalidConfigError = clientSite.error ?? data.turnstileConfigError;
    if (!invalidConfigError) {
      // Development/preview optional CAPTCHA mode when one or both keys are missing/empty:
      // disable widget, do not load Cloudflare JS, and do not display an error banner.
      return null;
    }
    const envLabel =
      data.platform === "aistudio"
        ? "this Google AI Studio preview environment (Vercel environment variables are separate and unavailable here)"
        : data.platform === "vercel"
          ? `this Vercel ${stage} environment`
          : `this ${stage} environment`;
    return (
      <SetupNotice>
        Cloudflare Turnstile configuration error for {envLabel}. {invalidConfigError}
      </SetupNotice>
    );
  }

  if (scriptFailed) {
    return (
      <SetupNotice>
        <div className="flex flex-col gap-2">
          <span>
            Human verification widget could not load. Check your connection or disable script
            blockers and retry.
          </span>
          <button
            type="button"
            onClick={() => setRetryCount((n) => n + 1)}
            className="w-fit rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary"
          >
            Retry verification
          </button>
        </div>
      </SetupNotice>
    );
  }

  return (
    <div className="space-y-2">
      <div ref={ref} className="min-h-16" />
      {status === "expired" && (
        <p role="status" className="text-xs text-muted-foreground">
          Human verification expired. Please complete the check again.
        </p>
      )}
      {status === "timeout" && (
        <div className="flex items-center justify-between gap-2 text-xs text-destructive">
          <span role="alert">Human verification timed out.</span>
          <button
            type="button"
            onClick={() => setRetryCount((n) => n + 1)}
            className="underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}
      {status === "error" && (
        <SetupNotice>
          <div className="flex flex-col gap-2">
            <span>{describeTurnstileError(errorCode, stage)}</span>
            <button
              type="button"
              onClick={() => setRetryCount((n) => n + 1)}
              className="w-fit rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary"
            >
              Retry verification
            </button>
          </div>
        </SetupNotice>
      )}
    </div>
  );
}
