import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { SiteLayout } from "@/components/site/Layout";
import { AuthCard, Field, FormError, SubmitButton } from "@/components/site/AuthCard";
import { Turnstile } from "@/components/site/Turnstile";
import { registerFn } from "@/lib/auth.functions";
import { validatePasswordStrength } from "@/lib/auth-security";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Create account — KeyVault" },
      { name: "description", content: "Create a KeyVault customer account." },
      { property: "og:title", content: "Create account — KeyVault" },
      { property: "og:description", content: "Create a KeyVault customer account." },
    ],
  }),
  component: Register,
});

function Register() {
  const [captcha, setCaptcha] = useState<string>();
  const [reset, setReset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const fe: Record<string, string> = {};
    if (!/^[a-z0-9_]{3,24}$/i.test(f["username"] ?? ""))
      fe["username"] = "3–24 letters, numbers or underscores";
    const pwErr = validatePasswordStrength(f["password"] ?? "");
    if (pwErr) fe["password"] = pwErr;
    if (f["password"] !== f["confirm"]) fe["confirm"] = "Passwords don't match";
    if (!f["terms"]) fe["terms"] = "Please accept the terms";
    setFieldErr(fe);
    setErr(null);
    if (Object.keys(fe).length) return;
    setLoading(true);
    try {
      await registerFn({
        data: {
          username: f["username"]!,
          email: f["email"]!,
          password: f["password"]!,
          acceptTerms: true,
          captcha,
          redirectTo: `${window.location.origin}/login`,
        },
      });
      setSentTo(f["email"]!);
      toast.success("Account created. Check your email to verify it.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Sign up failed";
      setErr(msg);
      toast.error(msg, { id: "register-error" });
      setCaptcha(undefined);
      setReset((n) => n + 1);
    } finally {
      setLoading(false);
    }
  }

  if (sentTo)
    return (
      <SiteLayout>
        <AuthCard title="Check your email" subtitle={`We sent a verification link to ${sentTo}.`}>
          <MailCheck className="h-10 w-10 text-primary" />
          <p className="text-sm text-muted-foreground">
            Click the link to activate your account, then log in.
          </p>
          <Link to="/login" className="block rounded-lg border py-3 text-center">
            Go to log in
          </Link>
        </AuthCard>
      </SiteLayout>
    );

  return (
    <SiteLayout>
      <AuthCard title="Create account" subtitle="New accounts start as customers.">
        <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
          <Field
            name="username"
            label="Username"
            autoComplete="username"
            error={fieldErr["username"]}
          />
          <Field name="email" label="Email" type="email" autoComplete="email" required />
          <Field
            name="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            error={fieldErr["password"]}
          />
          <Field
            name="confirm"
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            error={fieldErr["confirm"]}
          />
          <label className="flex items-start gap-2 text-sm text-muted-foreground">
            <input name="terms" type="checkbox" className="mt-1 accent-[var(--primary)]" />
            <span>
              I agree to the{" "}
              <Link to="/terms" className="text-primary">
                Terms
              </Link>{" "}
              and{" "}
              <Link to="/privacy" className="text-primary">
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          {fieldErr["terms"] && <p className="text-xs text-destructive">{fieldErr["terms"]}</p>}
          <Turnstile onToken={setCaptcha} resetKey={reset} />
          <FormError message={err} />
          <SubmitButton loading={loading}>Create account</SubmitButton>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          Have an account?{" "}
          <Link to="/login" className="text-primary">
            Log in
          </Link>
        </p>
      </AuthCard>
    </SiteLayout>
  );
}
