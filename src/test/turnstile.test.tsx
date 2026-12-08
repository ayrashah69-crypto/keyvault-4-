import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetTurnstileScriptLoaderForTests, Turnstile } from "@/components/site/Turnstile";
import { getPublicConfig } from "@/lib/auth.functions";

vi.mock("@/lib/auth.functions", () => ({
  getPublicConfig: vi.fn(),
}));

const mockGetPublicConfig = vi.mocked(getPublicConfig);

function renderTurnstile(onToken = vi.fn(), resetKey = 0) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    onToken,
    ...render(
      <QueryClientProvider client={qc}>
        <Turnstile onToken={onToken} resetKey={resetKey} />
      </QueryClientProvider>,
    ),
  };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetTurnstileScriptLoaderForTests();
  delete window.turnstile;
  document.head.querySelectorAll('script[src*="turnstile"]').forEach((s) => s.remove());
});

describe("Turnstile widget", () => {
  it("disables widget without loading Cloudflare JS or showing a banner when keys are missing in development", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    mockGetPublicConfig.mockResolvedValueOnce({
      turnstileSiteKey: null,
      turnstileSecretConfigured: false,
      turnstileConfigured: false,
      stage: "development",
      platform: "aistudio",
      turnstileConfigError: null,
    });

    const { container, onToken } = renderTurnstile();
    await waitFor(() => expect(mockGetPublicConfig).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelector(".animate-pulse")).toBeNull());
    expect(container).toBeEmptyDOMElement();
    expect(document.head.querySelector('script[src*="turnstile"]')).toBeNull();
    expect(onToken).not.toHaveBeenCalledWith(expect.any(String));
  });

  it("disables widget without loading Cloudflare JS or showing a banner when site key or secret key is missing in preview", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    mockGetPublicConfig.mockResolvedValueOnce({
      turnstileSiteKey: null,
      turnstileSecretConfigured: false,
      turnstileConfigured: false,
      stage: "preview",
      platform: "vercel",
      turnstileConfigError: null,
    });

    const { container } = renderTurnstile();
    await waitFor(() => expect(container.querySelector(".animate-pulse")).toBeNull());
    expect(container).toBeEmptyDOMElement();
    expect(document.head.querySelector('script[src*="turnstile"]')).toBeNull();
  });

  it("reports configuration error banner in development/preview when both keys exist but are identical or malformed", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    mockGetPublicConfig.mockResolvedValueOnce({
      turnstileSiteKey: null,
      turnstileSecretConfigured: false,
      turnstileConfigured: false,
      stage: "development",
      platform: "aistudio",
      turnstileConfigError:
        "VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value.",
    });

    const { onToken } = renderTurnstile();
    expect(
      await screen.findByText(
        /Cloudflare Turnstile configuration error for this Google AI Studio preview environment/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must not be the same value/,
      ),
    ).toBeInTheDocument();
    expect(document.head.querySelector('script[src*="turnstile"]')).toBeNull();
    expect(onToken).not.toHaveBeenCalledWith(expect.any(String));
  });

  it("shows fail-closed non-leaky notice in production when unconfigured", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    mockGetPublicConfig.mockResolvedValueOnce({
      turnstileSiteKey: null,
      turnstileSecretConfigured: false,
      turnstileConfigured: false,
      stage: "production",
      platform: "vercel",
      turnstileConfigError: null,
    });

    renderTurnstile();
    const notice = await screen.findByText(/Human verification is temporarily unavailable/i);
    expect(notice).toBeInTheDocument();
    expect(notice.textContent).not.toMatch(/VITE_TURNSTILE|TURNSTILE_SECRET/);
  });

  it("handles public config fetch failure with retry without claiming keys are missing", async () => {
    mockGetPublicConfig.mockRejectedValueOnce(new Error("Network error"));

    renderTurnstile();
    expect(
      await screen.findByText(/Could not verify human-verification configuration/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows retryable error when Cloudflare Turnstile script fails to load", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    mockGetPublicConfig.mockResolvedValue({
      turnstileSiteKey: "1x00000000000000000000AA",
      turnstileSecretConfigured: true,
      turnstileConfigured: true,
      stage: "production",
      platform: "vercel",
      turnstileConfigError: null,
    });

    renderTurnstile();

    const script = await waitFor(() => {
      const el = document.head.querySelector<HTMLScriptElement>('script[src*="turnstile"]');
      expect(el).not.toBeNull();
      return el!;
    });

    act(() => {
      script.dispatchEvent(new Event("error"));
    });

    expect(
      await screen.findByText(/Human verification widget could not load/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry verification/i })).toBeInTheDocument();
  });

  it("renders Turnstile widget using VITE_TURNSTILE_SITE_KEY and handles success, expiration, timeout, and 110200 hostname errors", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "0x4AAAAAAA_vite_site_key");
    mockGetPublicConfig.mockResolvedValue({
      turnstileSiteKey: "0x4AAAAAAA_vite_site_key",
      turnstileSecretConfigured: true,
      turnstileConfigured: true,
      stage: "preview",
      platform: "vercel",
      turnstileConfigError: null,
    });

    let capturedOpts: Record<string, unknown> = {};
    const removeSpy = vi.fn();
    window.turnstile = {
      render: vi.fn((_el, opts) => {
        capturedOpts = opts;
        return "widget-1";
      }),
      reset: vi.fn(),
      remove: removeSpy,
    };

    const { onToken, unmount } = renderTurnstile();

    await waitFor(() => expect(window.turnstile?.render).toHaveBeenCalledTimes(1));
    expect(capturedOpts["sitekey"]).toBe("0x4AAAAAAA_vite_site_key");

    act(() => {
      (capturedOpts["callback"] as (t: string) => void)("tok_123");
    });
    expect(onToken).toHaveBeenLastCalledWith("tok_123");

    act(() => {
      (capturedOpts["expired-callback"] as () => void)();
    });
    expect(onToken).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByText(/Human verification expired/i)).toBeInTheDocument();

    act(() => {
      (capturedOpts["timeout-callback"] as () => void)();
    });
    expect(onToken).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByText(/Human verification timed out/i)).toBeInTheDocument();

    act(() => {
      (capturedOpts["error-callback"] as (code?: string) => void)("110200");
    });
    expect(onToken).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByText(/Cloudflare Turnstile rejected this hostname/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Retry verification/i }));
    await waitFor(() => expect(window.turnstile?.render).toHaveBeenCalledTimes(2));

    unmount();
    expect(removeSpy).toHaveBeenCalledWith("widget-1");
  });

  it("allows login and registration form submission without CAPTCHA token when keys are missing in development/preview", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    mockGetPublicConfig.mockResolvedValue({
      turnstileSiteKey: null,
      turnstileSecretConfigured: false,
      turnstileConfigured: false,
      stage: "development",
      platform: "aistudio",
      turnstileConfigError: null,
    });

    const onSubmitPayload = vi.fn();
    function MockAuthForm() {
      const [captcha, setCaptcha] = useState<string>();
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitPayload({ captcha });
          }}
        >
          <Turnstile onToken={setCaptcha} />
          <button type="submit">Submit auth</button>
        </form>
      );
    }

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MockAuthForm />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(mockGetPublicConfig).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector(".animate-pulse")).toBeNull());
    expect(document.head.querySelector('script[src*="turnstile"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Submit auth" }));
    expect(onSubmitPayload).toHaveBeenCalledWith({ captcha: undefined });
  });
});
