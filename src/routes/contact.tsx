import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { SiteLayout, PageHeader } from "@/components/site/Layout";
import { Field } from "@/components/site/AuthCard";
import { Turnstile } from "@/components/site/Turnstile";
import { contactSchema } from "@/lib/contact-rules";
import { submitContactFn } from "@/lib/contact.functions";
import { useSession } from "@/hooks/use-auth";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — KeyVault" },
      { name: "description", content: "Get in touch with the KeyVault team." },
      { property: "og:title", content: "Contact — KeyVault" },
      { property: "og:description", content: "Get in touch with the KeyVault team." },
    ],
  }),
  component: Contact,
});

function Contact() {
  const { session } = useSession();
  const submit = useServerFn(submitContactFn);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [captcha, setCaptcha] = useState<string>();
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const m = useMutation({
    mutationFn: async () => {
      const parsed = contactSchema.safeParse({ name, email, message });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Check your input.");
      }
      return submit({ data: { ...parsed.data, captcha } });
    },
    onSuccess: () => {
      toast.success("Message received. Our team will respond via email.");
      setSent(true);
      setErr(null);
      setName("");
      setEmail("");
      setMessage("");
      setCaptcha(undefined);
      setTurnstileReset((k) => k + 1);
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Could not send message right now.";
      setErr(msg);
      setCaptcha(undefined);
      setTurnstileReset((k) => k + 1);
      toast.error(msg);
    },
  });

  return (
    <SiteLayout>
      <PageHeader title="Contact" subtitle="Questions about orders, memberships or partnerships." />
      <div className="mx-auto max-w-xl px-4 py-12">
        {sent ? (
          <div className="glass space-y-4 rounded-2xl p-6 text-sm">
            <h2 className="text-xl font-bold text-primary">Message sent</h2>
            <p className="text-muted-foreground">
              Thanks for reaching out. Your inquiry has been logged for our team and we'll follow up
              at the email address you provided.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setSent(false)}
                className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground"
              >
                Send another message
              </button>
              {session && (
                <Link
                  to="/dashboard"
                  search={{ tab: "support" }}
                  className="rounded-lg border px-4 py-2"
                >
                  Open support ticket
                </Link>
              )}
            </div>
          </div>
        ) : (
          <form
            className="glass space-y-4 rounded-2xl p-6"
            onSubmit={(e) => {
              e.preventDefault();
              setErr(null);
              m.mutate();
            }}
          >
            <Field
              label="Name"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Field
              label="Email"
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <label className="block text-sm">
              <span className="mb-1.5 block text-muted-foreground">Message</span>
              <textarea
                rows={5}
                required
                minLength={10}
                maxLength={4000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us how we can help (never share passwords or license keys)."
                className="w-full rounded-lg border border-input bg-secondary/60 px-3 py-3 outline-none focus:border-primary"
              />
            </label>
            <Turnstile onToken={setCaptcha} resetKey={turnstileReset} />
            {err && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm"
              >
                {err}
              </p>
            )}
            <button
              type="submit"
              disabled={m.isPending}
              className="w-full rounded-lg bg-primary py-3 font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50"
            >
              {m.isPending ? "Sending…" : "Send message"}
            </button>
            {session && (
              <p className="text-center text-xs text-muted-foreground">
                Have an existing account? You can also{" "}
                <Link
                  to="/dashboard"
                  search={{ tab: "support" }}
                  className="text-primary underline"
                >
                  open a support ticket
                </Link>{" "}
                in your dashboard.
              </p>
            )}
          </form>
        )}
      </div>
    </SiteLayout>
  );
}
