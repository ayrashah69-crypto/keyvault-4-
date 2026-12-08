import { describe, expect, it } from "vitest";
import {
  constantTimeEqual,
  sanitizeInternalRedirect,
  validateAuthRedirectUrl,
  validatePasswordStrength,
} from "@/lib/auth-security";

describe("Authentication and redirect security helpers", () => {
  it("sanitizes internal redirects and blocks open-redirect tricks", () => {
    expect(sanitizeInternalRedirect("/marketplace")).toBe("/marketplace");
    expect(sanitizeInternalRedirect("/dashboard?tab=wallet")).toBe("/dashboard?tab=wallet");
    expect(sanitizeInternalRedirect(undefined)).toBe("/dashboard");
    expect(sanitizeInternalRedirect("https://evil.example")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("//evil.example")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/ok\r\nSet-Cookie: a=b")).toBe("/dashboard");
  });

  it("validates auth email redirect URLs against origin, protocol, and route", () => {
    expect(
      validateAuthRedirectUrl(
        "https://keyvault.example/login?next=1#frag",
        "/login",
        "https://keyvault.example",
      ),
    ).toBe("https://keyvault.example/login");

    expect(
      validateAuthRedirectUrl(
        "http://localhost:3000/reset-password",
        "/reset-password",
        "http://localhost:3000",
      ),
    ).toBe("http://localhost:3000/reset-password");

    expect(() =>
      validateAuthRedirectUrl("https://evil.example/login", "/login", "https://keyvault.example"),
    ).toThrow(/origin mismatch/i);

    expect(() =>
      validateAuthRedirectUrl(
        "https://keyvault.example/admin",
        "/login",
        "https://keyvault.example",
      ),
    ).toThrow(/destination/i);

    expect(() =>
      validateAuthRedirectUrl("http://keyvault.example/login", "/login", "http://keyvault.example"),
    ).toThrow(/HTTPS/i);

    expect(() =>
      validateAuthRedirectUrl(
        "https://user:pass@keyvault.example/login",
        "/login",
        "https://keyvault.example",
      ),
    ).toThrow(/Invalid redirect URL/i);
  });

  it("performs constant-time comparison across equal, mismatched, and different-length secrets", async () => {
    expect(await constantTimeEqual("bootstrap-secret-123", "bootstrap-secret-123")).toBe(true);
    expect(await constantTimeEqual("bootstrap-secret-123", "bootstrap-secret-124")).toBe(false);
    expect(await constantTimeEqual("bootstrap-secret-123", "bootstrap-secret")).toBe(false);
    expect(await constantTimeEqual("", "")).toBe(false);
  });

  it("enforces password length bounds consistently", () => {
    expect(validatePasswordStrength("short")).toMatch(/at least 10/i);
    expect(validatePasswordStrength("a".repeat(129))).toMatch(/at most 128/i);
    expect(validatePasswordStrength("valid-passphrase-10")).toBeNull();
  });
});
