import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { SiteLayout } from "@/components/site/Layout";
import { AuthCard, Field, FormError, SubmitButton } from "@/components/site/AuthCard";
import { Turnstile } from "@/components/site/Turnstile";
import { forgotPasswordFn } from "@/lib/auth.functions";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Reset password — KeyVault" },
      { name: "description", content: "Request a password reset link." },
      { property: "og:title", content: "Reset password — KeyVault" },
      { property: "og:description", content: "Request a password reset link." },
    ],
  }),
  component: Forgot,
});

function Forgot() {
  const [captcha, setCaptcha] = useState<string>();
  const [reset, setReset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setErr(null);
    setLoading(true);
    try {
      await forgotPasswordFn({
        data: { email, captcha, redirectTo: `${window.location.origin}/reset-password` },
      });
      setSent(true);
      toast.success("If that email is registered, a reset link is on its way.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Request failed";
      setErr(msg);
      toast.error(msg, { id: "forgot-error" });
      setCaptcha(undefined);
      setReset((n) => n + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SiteLayout>
      <AuthCard title="Reset password" subtitle="We'll email you a secure reset link.">
        {sent ? (
          <p className="text-sm text-muted-foreground">
            If an account exists for that email, a reset link is on its way.
          </p>
        ) : (
          <form method="post" onSubmit={onSubmit} className="space-y-4">
            <Field name="email" label="Email" type="email" autoComplete="email" required />
            <Turnstile onToken={setCaptcha} resetKey={reset} />
            <FormError message={err} />
            <SubmitButton loading={loading}>Send reset link</SubmitButton>
          </form>
        )}
        <p className="text-center text-sm">
          <Link to="/login" className="text-primary">
            Back to log in
          </Link>
        </p>
      </AuthCard>
    </SiteLayout>
  );
}
