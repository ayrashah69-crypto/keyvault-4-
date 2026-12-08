import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  createDeposit,
  createTicket,
  getMe,
  myOrders,
  myTickets,
  myWallet,
  replyTicket,
  revealOrderKeys,
  updateMyProfile,
} from "@/lib/app.functions";
import { logPasswordChangedFn, verifyCurrentPasswordFn } from "@/lib/auth.functions";
import { validatePasswordStrength } from "@/lib/auth-security";
import { claimFirstAdmin } from "@/lib/admin.functions";
import { summarizeOrderItems } from "@/lib/marketplace-rules";
import { inr, toPaise } from "@/lib/money";
import {
  checkRazorpayOrder,
  createRazorpayOrder,
  myPayments,
  paymentConfig,
  verifyRazorpayPayment,
} from "@/lib/payments.functions";
import { DEPOSIT_MAX_PAISE, DEPOSIT_MIN_PAISE } from "@/lib/razorpay-signature";
import { submitDepositProof, viewDepositProof } from "@/lib/proofs.functions";
import { bytesToBase64 } from "@/lib/crypto-keys";
import { PROOF_MAX_BYTES, PROOF_TYPES } from "@/lib/proof-rules";
import { SetupNotice } from "@/components/site/Layout";
import { ProofPreviewModal } from "./ProofPreviewModal";
import {
  Badge,
  btn,
  btnGhost,
  Empty,
  ErrorBox,
  fmtDate,
  inputCls,
  Panel,
  Rows,
  StatusBadge,
  Table,
  Td,
  useSignOut,
} from "./ui";

export const meQuery = { queryKey: ["me"] };
export function useMe() {
  const fn = useServerFn(getMe);
  return useQuery({ ...meQuery, queryFn: () => fn() });
}
const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");

export function OrdersSection({ limit }: { limit?: number }) {
  const fn = useServerFn(myOrders);
  const reveal = useServerFn(revealOrderKeys);
  const q = useQuery({ queryKey: ["orders"], queryFn: () => fn() });
  const [keys, setKeys] = useState<Record<string, { id: string; value: string }[]>>({});
  const m = useMutation({
    mutationFn: (orderId: string) => reveal({ data: { orderId } }),
    onSuccess: (k, orderId) => setKeys((s) => ({ ...s, [orderId]: k })),
    onError: err,
  });
  if (q.isLoading) return <Rows />;
  if (q.error) return <ErrorBox error={q.error} />;
  const rows = (q.data ?? []).slice(0, limit);
  if (!rows.length) return <Empty>No orders yet.</Empty>;
  async function copyKey(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied");
    } catch {
      toast.error("Couldn't copy key automatically");
    }
  }
  return (
    <Table head={["Order", "Items", "Total", "Status", "Keys"]}>
      {rows.map((o) => {
        const isRevealing = m.isPending && m.variables === o.id;
        return (
          <tr key={o.id}>
            <Td>
              <span className="font-mono text-xs">{o.id.slice(0, 8)}</span>
              <div className="text-xs text-muted-foreground">{fmtDate(o.created_at)}</div>
            </Td>
            <Td>
              {summarizeOrderItems(o.order_items)}{" "}
              {o.channel === "wholesale" && <Badge tone="electric">wholesale</Badge>}
            </Td>
            <Td>{inr(o.total_paise)}</Td>
            <Td>
              <StatusBadge s={o.status} />
            </Td>
            <Td>
              {o.status !== "paid" ? (
                <span className="text-xs text-muted-foreground">Unavailable</span>
              ) : keys[o.id] ? (
                <ul className="space-y-1">
                  {keys[o.id]!.map((k) => (
                    <li key={k.id} className="flex items-center gap-2">
                      <code className="rounded bg-muted px-2 py-1 text-xs">{k.value}</code>
                      <button aria-label="Copy key" onClick={() => copyKey(k.value)}>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <button className={btnGhost} disabled={isRevealing} onClick={() => m.mutate(o.id)}>
                  <Eye className="h-4 w-4" />
                  {isRevealing ? "Revealing…" : "Reveal"}
                </button>
              )}
            </Td>
          </tr>
        );
      })}
    </Table>
  );
}

export function WalletSection() {
  const fn = useServerFn(myWallet);
  const dep = useServerFn(createDeposit);
  const depProof = useServerFn(submitDepositProof);
  const viewProof = useServerFn(viewDepositProof);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["wallet"], queryFn: () => fn() });
  const me = useMe();
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{
    open: boolean;
    loading: boolean;
    error: string | null;
    imageUrl: string | null;
    reference: string | null;
  }>({ open: false, loading: false, error: null, imageUrl: null, reference: null });

  const m = useMutation({
    mutationFn: async (v: { amount: string; reference: string; file: File | null }) => {
      const amount_paise = toPaise(v.amount);
      if (amount_paise < DEPOSIT_MIN_PAISE || amount_paise > DEPOSIT_MAX_PAISE) {
        throw new Error("Amount must be between ₹10 and ₹1,00,000.");
      }
      if (v.file) {
        if (!PROOF_TYPES.includes(v.file.type as (typeof PROOF_TYPES)[number])) {
          throw new Error("Payment proof must be a JPG, PNG, or WebP image.");
        }
        if (v.file.size <= 0 || v.file.size > PROOF_MAX_BYTES) {
          throw new Error("Screenshot must be between 1 byte and 5 MB.");
        }
        const bytes = new Uint8Array(await v.file.arrayBuffer());
        return depProof({
          data: {
            amount_paise,
            reference: v.reference,
            type: v.file.type as (typeof PROOF_TYPES)[number],
            base64: bytesToBase64(bytes),
          },
        });
      }
      return dep({ data: { amount_paise, reference: v.reference } });
    },
    onSuccess: () => {
      toast.success("Deposit request submitted for review");
      setProofFile(null);
      qc.invalidateQueries({ queryKey: ["wallet"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: err,
  });

  async function openProof(depositId: string, reference: string) {
    setPreview({ open: true, loading: true, error: null, imageUrl: null, reference });
    try {
      const res = await viewProof({ data: { depositId } });
      setPreview({
        open: true,
        loading: false,
        error: null,
        imageUrl: `data:${res.type};base64,${res.base64}`,
        reference,
      });
    } catch (e) {
      setPreview({
        open: true,
        loading: false,
        error: e instanceof Error ? e.message : "Unable to load proof.",
        imageUrl: null,
        reference,
      });
    }
  }

  return (
    <div className="space-y-6">
      <ProofPreviewModal
        {...preview}
        onClose={() =>
          setPreview({ open: false, loading: false, error: null, imageUrl: null, reference: null })
        }
      />
      <Panel title="Wallet balance">
        <p className="font-display text-3xl font-bold">
          {me.isLoading ? "…" : inr(me.data?.balance)}
        </p>
      </Panel>
      <OnlineTopUp />
      <Panel title="Manual deposit (bank / UPI transfer)">
        <p className="text-sm text-muted-foreground">
          Pay the owner using their official payment details, then submit your transaction reference
          and optional payment screenshot below. An admin verifies it before your wallet is
          credited. Limits: ₹10 – ₹1,00,000 per request.
        </p>
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            m.mutate(
              {
                amount: String(f.get("amount")),
                reference: String(f.get("reference")),
                file: proofFile,
              },
              { onSuccess: () => form.reset() },
            );
          }}
        >
          <input
            name="amount"
            placeholder="Amount (₹)"
            inputMode="decimal"
            required
            className={inputCls}
          />
          <input
            name="reference"
            placeholder="Transaction reference / UTR"
            required
            className={inputCls}
          />
          <label className="sm:col-span-2 block text-xs text-muted-foreground">
            <span className="mb-1 block">
              Payment proof screenshot (JPG, PNG, or WebP, max 5 MB — optional)
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className={inputCls}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setProofFile(file);
              }}
            />
          </label>
          <div className="sm:col-span-2">
            <button className={btn} disabled={m.isPending}>
              {m.isPending ? "Submitting…" : "Submit deposit request"}
            </button>
          </div>
        </form>
      </Panel>
      <Panel title="Deposit requests">
        {q.isLoading ? (
          <Rows />
        ) : q.error ? (
          <ErrorBox error={q.error} />
        ) : !q.data?.deposits.length ? (
          <Empty>No deposit requests.</Empty>
        ) : (
          <Table head={["Date", "Amount", "Reference", "Proof", "Status", "Note"]}>
            {q.data.deposits.map((d) => (
              <tr key={d.id}>
                <Td>{fmtDate(d.created_at)}</Td>
                <Td>{inr(d.amount_paise)}</Td>
                <Td className="font-mono text-xs">{d.reference}</Td>
                <Td>
                  {d.proof_path ? (
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() => openProof(d.id, d.reference)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">None</span>
                  )}
                </Td>
                <Td>
                  <StatusBadge s={d.status} />
                </Td>
                <Td className="text-muted-foreground">{d.admin_note || "—"}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      <Panel title="Online payment history">
        <PaymentsTable />
      </Panel>
      <Panel title="Transactions">
        <TransactionsTable rows={q.data?.transactions} loading={q.isLoading} error={q.error} />
      </Panel>
    </div>
  );
}

type RzpResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => {
      open: () => void;
      on: (e: string, cb: (r: { error?: { description?: string } }) => void) => void;
    };
  }
}

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => res();
    s.onerror = () => {
      s.remove();
      rej(new Error("Couldn't load the payment window. Check your connection."));
    };
    document.body.appendChild(s);
  });
}

function OnlineTopUp() {
  const cfgFn = useServerFn(paymentConfig);
  const create = useServerFn(createRazorpayOrder);
  const verify = useServerFn(verifyRazorpayPayment);
  const check = useServerFn(checkRazorpayOrder);
  const qc = useQueryClient();
  const me = useMe();
  const cfg = useQuery({ queryKey: ["pay-config"], queryFn: () => cfgFn(), staleTime: 300_000 });
  const [busy, setBusy] = useState(false);
  const refresh = () =>
    ["me", "wallet", "payments"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    let amount_paise: number;
    try {
      amount_paise = toPaise(String(new FormData(form).get("amount")));
    } catch (x) {
      return err(x);
    }
    if (amount_paise < DEPOSIT_MIN_PAISE || amount_paise > DEPOSIT_MAX_PAISE)
      return toast.error("Amount must be between ₹10 and ₹1,00,000.");
    setBusy(true);
    try {
      await loadCheckout();
      const o = await create({ data: { amount_paise } });
      const rzp = new window.Razorpay!({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount,
        currency: "INR",
        name: "KeyVault",
        description: "Wallet top-up",
        prefill: { email: me.data?.email ?? "" },
        handler: async (r: RzpResponse) => {
          const id = toast.loading("Verifying payment…");
          try {
            const v = await verify({
              data: {
                orderId: r.razorpay_order_id,
                paymentId: r.razorpay_payment_id,
                signature: r.razorpay_signature,
              },
            });
            if (v.status === "succeeded") {
              toast.success(`${inr(o.amount)} added to your wallet`, { id });
              form.reset();
            } else if (v.status === "failed")
              toast.error("Payment failed. You were not charged.", { id });
            else
              toast.message(
                "Payment is processing. Your wallet updates automatically once confirmed.",
                { id },
              );
          } catch (x) {
            toast.error(x instanceof Error ? x.message : "Couldn't verify payment", { id });
          }
          refresh();
          setBusy(false);
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
            check({ data: { orderId: o.orderId } })
              .catch(() => null)
              .finally(refresh);
          },
        },
      });
      rzp.on("payment.failed", (r) => {
        toast.error(r.error?.description ?? "Payment failed", { id: "rzp-fail" });
      });
      rzp.open();
    } catch (x) {
      err(x);
      setBusy(false);
    }
    return undefined;
  }

  return (
    <Panel title="Add funds online">
      {cfg.isLoading ? (
        <Rows n={1} />
      ) : cfg.error ? (
        <ErrorBox error={cfg.error} />
      ) : !cfg.data?.enabled ? (
        <SetupNotice>
          Online payments (UPI, cards, netbanking via Razorpay) aren't activated yet. Use a manual
          deposit below for now.
        </SetupNotice>
      ) : (
        <form className="grid gap-3 sm:grid-cols-[1fr_auto]" onSubmit={pay}>
          <input
            name="amount"
            placeholder="Amount (₹10 – ₹1,00,000)"
            inputMode="decimal"
            required
            className={inputCls}
          />
          <button className={btn} disabled={busy}>
            {busy ? "Processing…" : "Pay with Razorpay"}
          </button>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Your wallet is credited only after the payment is confirmed by Razorpay.
          </p>
        </form>
      )}
    </Panel>
  );
}

export function PaymentsTable() {
  const fn = useServerFn(myPayments);
  const check = useServerFn(checkRazorpayOrder);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["payments"], queryFn: () => fn() });
  const recheck = useMutation({
    mutationFn: (orderId: string) => check({ data: { orderId } }),
    onSuccess: (res) => {
      if (res.status === "succeeded")
        toast.success("Payment confirmed and credited to your wallet.");
      else if (res.status === "failed") toast.error("Payment failed.");
      else toast.message("Still awaiting confirmation from Razorpay.");
      ["me", "wallet", "payments"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: err,
  });
  if (q.isLoading) return <Rows />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data?.length) return <Empty>No online payments yet.</Empty>;
  return (
    <Table head={["Date", "Amount", "Payment ID", "Status", "Details", ""]}>
      {q.data.map((p) => {
        const checking = recheck.isPending && recheck.variables === p.provider_ref;
        return (
          <tr key={p.id}>
            <Td>{fmtDate(p.created_at)}</Td>
            <Td>{inr(p.amount_paise)}</Td>
            <Td className="font-mono text-xs">{p.provider_payment_id ?? p.provider_ref}</Td>
            <Td>
              <StatusBadge s={p.status} />
            </Td>
            <Td className="text-xs text-muted-foreground">
              {p.failure_reason ?? (p.status === "pending" ? "Awaiting confirmation" : "")}
            </Td>
            <Td>
              {p.status === "pending" && p.provider === "razorpay" && (
                <button
                  type="button"
                  className={btnGhost}
                  disabled={checking}
                  onClick={() => recheck.mutate(p.provider_ref)}
                >
                  {checking ? "Checking…" : "Re-check"}
                </button>
              )}
            </Td>
          </tr>
        );
      })}
    </Table>
  );
}

export function TransactionsTable({
  rows,
  loading,
  error,
  limit,
}: {
  rows:
    | {
        id: number;
        amount_paise: number;
        type: string;
        balance_after_paise: number;
        created_at: string;
      }[]
    | undefined;
  loading?: boolean;
  error?: unknown;
  limit?: number;
}) {
  if (loading) return <Rows />;
  if (error) return <ErrorBox error={error} />;
  if (!rows?.length) return <Empty>No transactions yet.</Empty>;
  return (
    <Table head={["Date", "Type", "Amount", "Balance after"]}>
      {rows.slice(0, limit).map((t) => (
        <tr key={t.id}>
          <Td>{fmtDate(t.created_at)}</Td>
          <Td className="capitalize">{t.type}</Td>
          <Td className={t.amount_paise >= 0 ? "text-primary" : ""}>
            {t.amount_paise >= 0 ? "+" : "−"}
            {inr(Math.abs(t.amount_paise))}
          </Td>
          <Td>{inr(t.balance_after_paise)}</Td>
        </tr>
      ))}
    </Table>
  );
}

export function TicketsSection() {
  const fn = useServerFn(myTickets);
  const create = useServerFn(createTicket);
  const reply = useServerFn(replyTicket);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tickets"], queryFn: () => fn() });
  const done = () => qc.invalidateQueries({ queryKey: ["tickets"] });
  const c = useMutation({
    mutationFn: (v: { subject: string; body: string }) => create({ data: v }),
    onSuccess: () => {
      toast.success("Ticket created");
      done();
    },
    onError: err,
  });
  const r = useMutation({
    mutationFn: (v: { ticketId: string; body: string }) => reply({ data: v }),
    onSuccess: done,
    onError: err,
  });
  return (
    <div className="space-y-6">
      <Panel title="New ticket">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            c.mutate(
              { subject: String(f.get("subject")), body: String(f.get("body")) },
              { onSuccess: () => (e.target as HTMLFormElement).reset() },
            );
          }}
        >
          <input
            name="subject"
            placeholder="Subject"
            required
            minLength={3}
            maxLength={140}
            className={inputCls}
          />
          <textarea
            name="body"
            placeholder="Describe your issue (never share passwords or full keys)"
            required
            rows={4}
            maxLength={4000}
            className={inputCls}
          />
          <button className={btn} disabled={c.isPending}>
            Create ticket
          </button>
        </form>
      </Panel>
      {q.isLoading ? (
        <Rows />
      ) : q.error ? (
        <ErrorBox error={q.error} />
      ) : !q.data?.length ? (
        <Empty>No tickets yet.</Empty>
      ) : (
        q.data.map((t) => (
          <Panel key={t.id} title={t.subject} action={<StatusBadge s={t.status} />}>
            <ThreadView messages={t.support_messages} />
            {t.status !== "closed" && (
              <ReplyForm
                pending={r.isPending}
                onSend={(body) => r.mutate({ ticketId: t.id, body })}
              />
            )}
          </Panel>
        ))
      )}
    </div>
  );
}

export function ThreadView({
  messages,
}: {
  messages: { id: string; body: string; is_staff: boolean; created_at: string }[];
}) {
  return (
    <ul className="space-y-2">
      {[...messages]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((m) => (
          <li
            key={m.id}
            className={`rounded-lg p-3 text-sm ${m.is_staff ? "bg-electric/10" : "bg-muted"}`}
          >
            <div className="mb-1 text-xs text-muted-foreground">
              {m.is_staff ? "Support" : "Customer"} · {fmtDate(m.created_at)}
            </div>
            <p className="whitespace-pre-wrap">{m.body}</p>
          </li>
        ))}
    </ul>
  );
}
export function ReplyForm({ onSend, pending }: { onSend: (b: string) => void; pending: boolean }) {
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const el = e.currentTarget.elements.namedItem("b") as HTMLInputElement;
        if (el.value.trim()) {
          onSend(el.value);
          el.value = "";
        }
      }}
    >
      <input name="b" placeholder="Write a reply" maxLength={4000} className={inputCls} />
      <button className={btn} disabled={pending}>
        Send
      </button>
    </form>
  );
}

export function ProfileSection() {
  const me = useMe();
  const signOut = useSignOut();
  const qc = useQueryClient();
  const updateProfile = useServerFn(updateMyProfile);
  const claimAdmin = useServerFn(claimFirstAdmin);
  const verifyCurrentPassword = useServerFn(verifyCurrentPasswordFn);
  const logPasswordChanged = useServerFn(logPasswordChangedFn);
  const [loading, setLoading] = useState(false);
  const [usernameInput, setUsernameInput] = useState("");
  const [adminSecretInput, setAdminSecretInput] = useState("");

  const updateUsernameMutation = useMutation({
    mutationFn: (newUname: string) => updateProfile({ data: { username: newUname } }),
    onSuccess: () => {
      toast.success("Username updated");
      qc.invalidateQueries({ queryKey: ["me"] });
      setUsernameInput("");
    },
    onError: err,
  });

  const claimAdminMutation = useMutation({
    mutationFn: (sec: string) => claimAdmin({ data: { bootstrapSecret: sec } }),
    onSuccess: () => {
      toast.success("Admin role activated. Welcome, Owner!");
      qc.invalidateQueries({ queryKey: ["me"] });
      setAdminSecretInput("");
    },
    onError: err,
  });

  async function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const password = String(f.get("new") ?? "");
    const current = String(f.get("current") ?? "");
    if (!current) return toast.error("Enter your current password");
    const pwErr = validatePasswordStrength(password);
    if (pwErr) return toast.error(pwErr);
    if (password === current)
      return toast.error("New password must differ from your current password");
    if (password !== f.get("confirm")) return toast.error("Passwords don't match");
    setLoading(true);
    try {
      await verifyCurrentPassword({ data: { currentPassword: current } });
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error(error.message);
      await logPasswordChanged({}).catch(() => null);
      toast.success("Password changed");
      form.reset();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't change password");
    } finally {
      setLoading(false);
    }
    return undefined;
  }
  if (me.isLoading) return <Rows />;
  if (me.error) return <ErrorBox error={me.error} />;
  if (!me.data) return <Empty>Unable to load profile details.</Empty>;
  const d = me.data;
  return (
    <div className="space-y-6">
      <Panel title="Account details">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Username</dt>
            <dd className="font-medium">{d.username}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-medium">{d.email}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Account status</dt>
            <dd>
              <StatusBadge s={d.status} />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Roles</dt>
            <dd className="flex gap-1">
              <Badge>customer</Badge>
              {d.isReseller && <Badge tone="electric">reseller</Badge>}
              {d.isAdmin && <Badge tone="primary">admin</Badge>}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Member since</dt>
            <dd>{fmtDate(d.joined)}</dd>
          </div>
        </dl>
      </Panel>

      <Panel title="Edit profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (usernameInput.trim())
              updateUsernameMutation.mutate(usernameInput.trim().toLowerCase());
          }}
          className="grid gap-3 sm:max-w-md"
        >
          <label className="text-xs text-muted-foreground">
            Change Username (3–24 lowercase letters, numbers, or _)
          </label>
          <div className="flex gap-2">
            <input
              placeholder={d.username}
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              pattern="^[a-z0-9_]{3,24}$"
              className={inputCls}
            />
            <button
              className={btn}
              disabled={
                updateUsernameMutation.isPending ||
                !usernameInput.trim() ||
                usernameInput.trim().toLowerCase() === d.username
              }
            >
              {updateUsernameMutation.isPending ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </Panel>

      {!d.isAdmin && (
        <Panel title="Owner admin activation">
          <p className="text-sm text-muted-foreground mb-3">
            If you are the platform owner setting up this instance for the first time, enter the{" "}
            <code className="rounded bg-muted px-1 text-xs font-mono">ADMIN_BOOTSTRAP_SECRET</code>{" "}
            from your server environment to claim the administrator role. This can only be done
            once, and the secret <strong>must</strong> be configured in your deployment before this
            form will work.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (adminSecretInput.trim()) claimAdminMutation.mutate(adminSecretInput.trim());
            }}
            className="grid gap-3 sm:max-w-md"
          >
            <input
              type="password"
              placeholder="Bootstrap secret (required)"
              value={adminSecretInput}
              onChange={(e) => setAdminSecretInput(e.target.value)}
              required
              className={inputCls}
            />
            <button
              className={btn}
              disabled={claimAdminMutation.isPending || !adminSecretInput.trim()}
            >
              {claimAdminMutation.isPending ? "Claiming…" : "Claim admin role"}
            </button>
          </form>
        </Panel>
      )}

      <Panel title="Change password">
        <form method="post" onSubmit={changePassword} className="grid gap-3 sm:max-w-md">
          <input
            name="current"
            type="password"
            placeholder="Current password"
            autoComplete="current-password"
            required
            className={inputCls}
          />
          <input
            name="new"
            type="password"
            placeholder="New password"
            autoComplete="new-password"
            required
            className={inputCls}
          />
          <input
            name="confirm"
            type="password"
            placeholder="Confirm new password"
            autoComplete="new-password"
            required
            className={inputCls}
          />
          <button className={btn} disabled={loading}>
            Update password
          </button>
        </form>
      </Panel>
      <Panel title="Sessions">
        <p className="mb-3 text-sm text-muted-foreground">
          Sign out of KeyVault on every device, including this one.
        </p>
        <button
          className={btnGhost}
          onClick={() => {
            if (confirm("Sign out of all devices?")) signOut("global");
          }}
        >
          Log out everywhere
        </button>
      </Panel>
    </div>
  );
}
