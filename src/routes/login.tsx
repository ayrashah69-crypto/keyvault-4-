import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { SiteLayout } from "@/components/site/Layout";
import { AuthCard, Field, FormError, SubmitButton } from "@/components/site/AuthCard";
import { Turnstile } from "@/components/site/Turnstile";
import { loginFn } from "@/lib/auth.functions";
import { sanitizeInternalRedirect } from "@/lib/auth-security";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/login")({
  validateSearch: (s) => z.object({ redirect: z.string().optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "Log in — KeyVault" },
      { name: "description", content: "Log in to your KeyVault account." },
      { property: "og:title", content: "Log in — KeyVault" },
      { property: "og:description", content: "Log in to your KeyVault account." },
    ],
  }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const { redirect } = Route.useSearch();
  const [captcha, setCaptcha] = useState<string>();
  const [reset, setReset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErr(null);
    setLoading(true);
    try {
      const s = await loginFn({
        data: {
          identifier: String(f.get("identifier")),
          password: String(f.get("password")),
          captcha,
        },
      });
      const { error } = await supabase.auth.setSession(s);
      if (error) throw error;
      toast.success("Welcome back!");
      const safe = sanitizeInternalRedirect(redirect, "/dashboard");
      navigate({ to: safe, replace: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Login failed";
      setErr(msg);
      toast.error(msg, { id: "login-error" });
      setCaptcha(undefined);
      setReset((n) => n + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SiteLayout>
      <AuthCard title="Welcome back" subtitle="Log in with your email or username.">
        <form method="post" onSubmit={onSubmit} className="space-y-4">
          <Field
            name="identifier"
            label="Email or username"
            autoComplete="username"
            required
            minLength={3}
          />
          <Field
            name="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            required
          />
          <div className="text-right text-sm">
            <Link to="/forgot-password" className="text-electric">
              Forgot password?
            </Link>
          </div>
          <Turnstile onToken={setCaptcha} resetKey={reset} />
          <FormError message={err} />
          <SubmitButton loading={loading}>Log in</SubmitButton>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          No account?{" "}
          <Link to="/register" className="text-primary">
            Sign up
          </Link>
        </p>
      </AuthCard>
    </SiteLayout>
  );
}
