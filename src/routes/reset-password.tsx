import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SiteLayout } from "@/components/site/Layout";
import { AuthCard, Field, FormError, SubmitButton } from "@/components/site/AuthCard";
import { supabase } from "@/integrations/supabase/client";
import { validatePasswordStrength } from "@/lib/auth-security";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set a new password — KeyVault" },
      { name: "description", content: "Choose a new password for your KeyVault account." },
      { property: "og:title", content: "Set a new password — KeyVault" },
      { property: "og:description", content: "Choose a new password for your KeyVault account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

type LinkState = "checking" | "ready" | "invalid" | "signed-in";

/** True when the session came from a password-recovery link (GoTrue sets amr method "recovery"). */
function isRecoverySession(accessToken: string) {
  try {
    const payload = JSON.parse(
      atob(accessToken.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { amr?: { method?: string }[] };
    return (payload.amr ?? []).some((a) => a.method === "recovery");
  } catch {
    return false;
  }
}

function linkError() {
  const params = new URLSearchParams(
    window.location.hash.replace(/^#/, "") || window.location.search,
  );
  return params.get("error_description") || params.get("error");
}

function ResetPassword() {
  const navigate = useNavigate();
  const [state, setState] = useState<LinkState>("checking");
  const [reason, setReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const linkErr = linkError();
    if (linkErr) {
      setReason(linkErr.replace(/\+/g, " "));
      setState("invalid");
      return;
    }
    let settled = false;
    const { data } = supabase.auth.onAuthStateChange((e) => {
      if (e === "PASSWORD_RECOVERY") {
        settled = true;
        setState("ready");
      }
    });
    supabase.auth.getSession().then(({ data: s }) => {
      if (settled) return;
      if (s.session) {
        settled = true;
        setState(isRecoverySession(s.session.access_token) ? "ready" : "signed-in");
      }
    });
    const t = setTimeout(() => {
      if (!settled) setState("invalid");
    }, 4000);
    return () => {
      clearTimeout(t);
      data.subscription.unsubscribe();
    };
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const pw = String(f.get("password"));
    const pwErr = validatePasswordStrength(pw);
    if (pwErr) return setErr(pwErr);
    if (pw !== f.get("confirm")) return setErr("Passwords don't match");
    setLoading(true);
    setErr(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setLoading(false);
    if (error) {
      setErr(error.message);
      toast.error(error.message, { id: "reset-error" });
      return;
    }
    await supabase.auth.signOut({ scope: "global" });
    toast.success("Password updated. Please log in.");
    navigate({ to: "/login", replace: true });
  }

  return (
    <SiteLayout>
      <AuthCard title="Set a new password" subtitle="Your other sessions will be signed out.">
        {state === "checking" && (
          <p className="text-sm text-muted-foreground">Checking your reset link…</p>
        )}
        {state === "invalid" && (
          <div className="space-y-3 text-sm">
            <p
              role="alert"
              className="rounded-lg border border-destructive/50 bg-destructive/10 p-3"
            >
              This reset link is invalid or has expired{reason ? ` (${reason})` : ""}. Reset links
              can only be used once and expire after a short time.
            </p>
            <Link
              to="/forgot-password"
              className="block rounded-lg bg-primary py-3 text-center font-semibold text-primary-foreground"
            >
              Request a new link
            </Link>
          </div>
        )}
        {state === "signed-in" && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              You're already signed in. To change your password, use Profile & security in your
              dashboard.
            </p>
            <Link
              to="/dashboard"
              search={{ tab: "profile" }}
              className="block rounded-lg border py-3 text-center"
            >
              Go to Profile & security
            </Link>
          </div>
        )}
        {state === "ready" && (
          <form method="post" onSubmit={onSubmit} className="space-y-4">
            <Field
              name="password"
              label="New password"
              type="password"
              autoComplete="new-password"
              required
            />
            <Field
              name="confirm"
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              required
            />
            <FormError message={err} />
            <SubmitButton loading={loading}>Update password</SubmitButton>
          </form>
        )}
      </AuthCard>
    </SiteLayout>
  );
}
