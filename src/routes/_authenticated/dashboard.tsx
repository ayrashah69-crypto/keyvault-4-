import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { toast } from "sonner";
import { LayoutDashboard, ShoppingBag, Wallet, LifeBuoy, User, Crown } from "lucide-react";
import {
  Shell,
  Panel,
  Stat,
  StatusBadge,
  Empty,
  ErrorBox,
  Rows,
  btn,
  btnGhost,
  inputCls,
  fmtDate,
} from "@/components/dash/ui";
import { buyMembership } from "@/lib/payments.functions";
import {
  OrdersSection,
  ProfileSection,
  TicketsSection,
  TransactionsTable,
  WalletSection,
  useMe,
} from "@/components/dash/sections";
import { myWallet, applyMembership } from "@/lib/app.functions";
import { listPlans } from "@/lib/catalog.functions";
import { daysRemaining, isMembershipActive, RESELLER_REF_REGEX } from "@/lib/reseller-rules";
import { inr } from "@/lib/money";
import { SetupNotice } from "@/components/site/Layout";

const tabs = ["overview", "purchases", "wallet", "membership", "support", "profile"] as const;

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (s) => z.object({ tab: z.enum(tabs).optional().catch(undefined) }).parse(s),
  head: () => ({
    meta: [
      { title: "Dashboard — KeyVault" },
      { name: "description", content: "Your KeyVault account dashboard." },
      { property: "og:title", content: "Dashboard — KeyVault" },
      { property: "og:description", content: "Your KeyVault account dashboard." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const tab = Route.useSearch().tab ?? "overview";
  const navigate = useNavigate();
  const me = useMe();
  const links = [
    ...(me.data?.isReseller ? [{ to: "/reseller-portal" as const, label: "Reseller portal" }] : []),
    ...(me.data?.isAdmin ? [{ to: "/admin" as const, label: "Admin panel" }] : []),
    { to: "/marketplace" as const, label: "Marketplace" },
  ];
  return (
    <Shell
      title="My dashboard"
      active={tab}
      onSelect={(t) => navigate({ to: "/dashboard", search: { tab: t as (typeof tabs)[number] } })}
      links={links}
      nav={[
        { id: "overview", label: "Overview", icon: LayoutDashboard },
        { id: "purchases", label: "My purchases", icon: ShoppingBag },
        { id: "wallet", label: "Wallet & deposits", icon: Wallet },
        { id: "membership", label: "Reseller program", icon: Crown },
        { id: "support", label: "Support", icon: LifeBuoy },
        { id: "profile", label: "Profile & security", icon: User },
      ]}
    >
      {tab === "overview" && <Overview />}
      {tab === "purchases" && (
        <Panel title="My purchases">
          <OrdersSection />
        </Panel>
      )}
      {tab === "wallet" && <WalletSection />}
      {tab === "membership" && <MembershipSection />}
      {tab === "support" && <TicketsSection />}
      {tab === "profile" && <ProfileSection />}
    </Shell>
  );
}

function Overview() {
  const me = useMe();
  const w = useServerFn(myWallet);
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => w() });
  if (me.isLoading) return <Rows n={4} />;
  if (me.error) return <ErrorBox error={me.error} />;
  const pending = wallet.data?.deposits.filter((d) => d.status === "pending").length ?? 0;
  const purchases = wallet.data?.transactions.filter((t) => t.type === "purchase").length ?? 0;
  return (
    <>
      {wallet.error && <ErrorBox error={wallet.error} />}
      <div>
        <h2 className="text-2xl font-bold">Welcome, {me.data?.username}</h2>
        <p className="text-sm text-muted-foreground">{me.data?.email}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat i={0} label="Wallet balance" value={inr(me.data?.balance)} />
        <Stat i={1} label="Purchases" value={purchases} />
        <Stat i={2} label="Pending deposits" value={pending} />
        <Stat
          i={3}
          label="Membership"
          value={me.data?.activeMembership?.membership_plans?.name ?? "None"}
        />
      </div>
      {!me.data?.isReseller && (
        <Panel>
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-semibold">Join the reseller program</h3>
              <p className="text-sm text-muted-foreground">
                Unlock wholesale pricing and bulk orders.
              </p>
            </div>
            <Link to="/dashboard" search={{ tab: "membership" }} className={btn}>
              JOIN RESELLER PROGRAM
            </Link>
          </div>
        </Panel>
      )}
      <Panel title="Recent orders">
        <OrdersSection limit={5} />
      </Panel>
      <Panel title="Recent transactions">
        <TransactionsTable
          rows={wallet.data?.transactions}
          loading={wallet.isLoading}
          error={wallet.error}
          limit={5}
        />
      </Panel>
    </>
  );
}

export function MembershipSection() {
  const me = useMe();
  const plansFn = useServerFn(listPlans);
  const apply = useServerFn(applyMembership);
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => plansFn() });
  const m = useMutation({
    mutationFn: (v: { planId: string; paymentReference: string }) => apply({ data: v }),
    onSuccess: () => {
      toast.success("Application submitted. An admin will verify your payment.");
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const buy = useServerFn(buyMembership);
  const w = useMutation({
    mutationFn: (planId: string) => buy({ data: { planId, idempotencyKey: crypto.randomUUID() } }),
    onSuccess: () => {
      toast.success("Membership active. Welcome to the reseller program!");
      ["me", "wallet", "r-catalog"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  const active = me.data?.activeMembership;
  const pending = !!me.data?.memberships.some((x) => x.status === "pending");
  const daysLeft = daysRemaining(active?.expires_at);
  const open = me.data?.memberships.find((x) => x.status === "pending" || isMembershipActive(x));
  return (
    <div className="space-y-6">
      <Panel title="Your memberships">
        {me.isLoading ? (
          <Rows />
        ) : me.error ? (
          <ErrorBox error={me.error} />
        ) : !me.data?.memberships.length ? (
          <Empty>No membership yet.</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {me.data.memberships.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="font-medium">{x.membership_plans?.name}</span>
                <span className="text-muted-foreground">
                  {x.expires_at
                    ? `Expires ${fmtDate(x.expires_at)}`
                    : `Requested ${fmtDate(x.created_at)}`}
                </span>
                <StatusBadge
                  s={
                    x.status === "active" && x.expires_at && new Date(x.expires_at) < new Date()
                      ? "expired"
                      : x.status
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {active && (
        <Panel>
          <p className="text-sm">
            <b>{active.membership_plans?.name}</b> plan active · <b>{daysLeft}</b> day
            {daysLeft === 1 ? "" : "s"} left (expires {fmtDate(active.expires_at)}). Renew any time
            from your wallet — days are added on top.
          </p>
        </Panel>
      )}
      <SetupNotice>
        Fastest: buy instantly from your wallet balance. Or pay the plan price using the owner's
        official payment details, then enter your transaction reference. Membership activates only
        after an admin verifies the payment.
      </SetupNotice>
      {plans.isLoading ? (
        <Rows />
      ) : plans.error ? (
        <ErrorBox error={plans.error} />
      ) : !plans.data?.length ? (
        <Empty>No reseller plans available right now.</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.data.map((p) => {
            const insufficient = (me.data?.balance ?? 0) < p.price_paise;
            return (
              <Panel key={p.id} title={p.name}>
                <p className="font-display text-3xl font-bold">{inr(p.price_paise)}</p>
                <p className="text-xs text-muted-foreground">
                  {p.duration_days} days · {(p.discount_bps / 100).toFixed(1)}% off wholesale · up
                  to {p.max_bulk_qty} per order
                </p>
                <ul className="my-4 space-y-1 text-sm">
                  {p.benefits.map((b) => (
                    <li key={b}>• {b}</li>
                  ))}
                </ul>
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const ref = String(new FormData(form).get("ref") ?? "").trim();
                    if (!RESELLER_REF_REGEX.test(ref)) {
                      toast.error("Payment reference must be 6–64 letters, numbers, or hyphens.");
                      return;
                    }
                    m.mutate(
                      { planId: p.id, paymentReference: ref },
                      { onSuccess: () => form.reset() },
                    );
                  }}
                >
                  <input
                    name="ref"
                    placeholder="Payment reference"
                    required
                    disabled={!!open}
                    className={inputCls}
                  />
                  <button className={`${btn} w-full`} disabled={!!open || m.isPending}>
                    {open ? "Membership open" : "Apply with payment reference"}
                  </button>
                </form>
                <button
                  className={`${btnGhost} mt-2 w-full`}
                  disabled={pending || w.isPending}
                  onClick={() => {
                    if (insufficient) {
                      toast.error(
                        `Need ${inr(p.price_paise)} in your wallet. Add funds in Wallet & deposits first.`,
                      );
                      return;
                    }
                    if (
                      window.confirm(
                        `${active ? "Renew / switch to" : "Buy"} ${p.name} for ${inr(p.price_paise)} from your wallet (balance ${inr(me.data?.balance)})?`,
                      )
                    ) {
                      w.mutate(p.id);
                    }
                  }}
                >
                  {active ? `Renew from wallet (+${p.duration_days} days)` : "Buy now from wallet"}
                </button>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
