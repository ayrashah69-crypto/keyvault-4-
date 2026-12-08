import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { LayoutDashboard, Tags, ShoppingBag, LifeBuoy, User } from "lucide-react";
import {
  Shell,
  Panel,
  Stat,
  Table,
  Td,
  Empty,
  ErrorBox,
  Rows,
  Badge,
  btn,
  btnGhost,
  inputCls,
  fmtDate,
} from "@/components/dash/ui";
import { OrdersSection, ProfileSection, TicketsSection, useMe } from "@/components/dash/sections";
import { SetupNotice } from "@/components/site/Layout";
import { resellerCatalog, setSellingPrice, purchase, myOrders } from "@/lib/app.functions";
import {
  daysRemaining,
  validateBulkQuantity,
  validateResellerSellingPrice,
} from "@/lib/reseller-rules";
import { inr, toPaise } from "@/lib/money";

const tabs = ["overview", "catalog", "orders", "support", "profile"] as const;

export const Route = createFileRoute("/_authenticated/reseller-portal")({
  validateSearch: (s) => z.object({ tab: z.enum(tabs).optional().catch(undefined) }).parse(s),
  head: () => ({
    meta: [
      { title: "Reseller portal — KeyVault" },
      { name: "description", content: "KeyVault reseller portal." },
      { property: "og:title", content: "Reseller portal — KeyVault" },
      { property: "og:description", content: "KeyVault reseller portal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Portal,
});

function Portal() {
  const tab = Route.useSearch().tab ?? "overview";
  const navigate = useNavigate();
  const me = useMe();
  if (me.isLoading)
    return (
      <div className="p-8">
        <Rows n={4} />
      </div>
    );
  if (me.error)
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorBox error={me.error} />
      </div>
    );
  if (!me.data?.isReseller)
    return (
      <div className="mx-auto max-w-xl space-y-4 p-8">
        <SetupNotice>
          The reseller portal is available once your reseller application is approved. You can apply
          and see your application status in your dashboard.
        </SetupNotice>
        <Link to="/dashboard" search={{ tab: "membership" }} className="text-primary">
          Go to the reseller program →
        </Link>
      </div>
    );
  return (
    <Shell
      title="Reseller portal"
      badge="Reseller"
      active={tab}
      onSelect={(t) =>
        navigate({ to: "/reseller-portal", search: { tab: t as (typeof tabs)[number] } })
      }
      links={[
        { to: "/dashboard", label: "My dashboard" },
        ...(me.data.isAdmin ? [{ to: "/admin" as const, label: "Admin panel" }] : []),
      ]}
      nav={[
        { id: "overview", label: "Overview", icon: LayoutDashboard },
        { id: "catalog", label: "Wholesale catalog", icon: Tags },
        { id: "orders", label: "Purchase history", icon: ShoppingBag },
        { id: "support", label: "Support", icon: LifeBuoy },
        { id: "profile", label: "Account settings", icon: User },
      ]}
    >
      {tab === "overview" && <Overview />}
      {tab === "catalog" && <Catalog />}
      {tab === "orders" && (
        <Panel title="Purchase history">
          <OrdersSection />
        </Panel>
      )}
      {tab === "support" && <TicketsSection />}
      {tab === "profile" && <ProfileSection />}
    </Shell>
  );
}

function useCatalog() {
  const fn = useServerFn(resellerCatalog);
  return useQuery({ queryKey: ["r-catalog"], queryFn: () => fn() });
}

function Overview() {
  const me = useMe();
  const cat = useCatalog();
  const o = useServerFn(myOrders);
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => o() });
  const m = me.data?.activeMembership;
  const wholesale = (orders.data ?? []).filter(
    (x) => x.channel === "wholesale" && x.status === "paid",
  );
  const daysLeft = daysRemaining(m?.expires_at);
  const spent = wholesale.reduce((s, x) => s + x.total_paise, 0);
  const keys = wholesale.reduce((s, x) => s + x.order_items.length, 0);
  return (
    <>
      {orders.error && <ErrorBox error={orders.error} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat i={0} label="Plan" value={m?.membership_plans?.name ?? "—"} />
        <Stat
          i={1}
          label="Days remaining"
          value={
            <span>
              {daysLeft}
              <span className="block text-xs font-normal text-muted-foreground">
                expires {fmtDate(m?.expires_at)}
              </span>
            </span>
          }
        />
        <Stat i={2} label="Wallet balance" value={inr(me.data?.balance)} />
        <Stat i={3} label="Spent at wholesale" value={inr(spent)} />
      </div>
      <Panel title="Your plan">
        {cat.isLoading ? (
          <Rows />
        ) : cat.error ? (
          <ErrorBox error={cat.error} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {(cat.data!.plan.discount_bps / 100).toFixed(1)}% off wholesale prices · up to{" "}
            {cat.data!.plan.max_bulk_qty} keys per order · {wholesale.length} wholesale orders ·{" "}
            {keys} keys bought so far.{" "}
            <Link to="/dashboard" search={{ tab: "membership" }} className="text-primary">
              Renew plan →
            </Link>
          </p>
        )}
      </Panel>
      <p className="text-xs text-muted-foreground">
        Revenue from your own customers isn't tracked here, so no sales or profit figures are shown.
        Your margin per key is shown in the catalog, based on the selling price you set.
      </p>
    </>
  );
}

type Item = NonNullable<ReturnType<typeof useCatalog>["data"]>["products"][number];
function Catalog() {
  const cat = useCatalog();
  const [q, setQ] = useState("");
  if (cat.isLoading) return <Rows n={5} />;
  if (cat.error) return <ErrorBox error={cat.error} />;
  const items = cat.data!.products.filter((p) =>
    `${p.name} ${p.category}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <Panel
      title="Wholesale catalog"
      action={
        <input
          aria-label="Search"
          placeholder="Search…"
          className={`${inputCls} max-w-56 py-2`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      }
    >
      {items.length === 0 ? (
        <Empty>No products available yet.</Empty>
      ) : (
        <Table
          head={["Product", "Retail", "Your price", "Stock", "Your selling price", "Margin", "Buy"]}
        >
          {items.map((p) => (
            <CatalogRow key={p.id} p={p} max={cat.data!.plan.max_bulk_qty} />
          ))}
        </Table>
      )}
    </Panel>
  );
}

function CatalogRow({ p, max }: { p: Item; max: number }) {
  const qc = useQueryClient();
  const setPrice = useServerFn(setSellingPrice);
  const buy = useServerFn(purchase);
  const [price, setPriceV] = useState(p.selling_paise ? String(p.selling_paise / 100) : "");
  const [qty, setQty] = useState("1");
  const sp = useMutation({
    mutationFn: async () => {
      const sellingPaise = toPaise(price);
      const check = validateResellerSellingPrice({
        sellingPaise,
        wholesalePaise: p.wholesale_paise,
        minResalePaise: p.min_resale_paise,
        maxResalePaise: p.max_resale_paise,
      });
      if (!check.ok) throw new Error(check.reason);
      return setPrice({ data: { productId: p.id, selling_paise: sellingPaise } });
    },
    onSuccess: () => {
      toast.success("Selling price saved");
      qc.invalidateQueries({ queryKey: ["r-catalog"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save"),
  });
  const b = useMutation({
    mutationFn: async (validQty: number) =>
      buy({ data: { productId: p.id, qty: validQty, idempotencyKey: crypto.randomUUID() } }),
    onSuccess: () => {
      toast.success("Purchased. Your keys are in Purchase history.");
      ["me", "r-catalog", "orders", "wallet", "catalog"].forEach((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Purchase failed"),
  });
  const margin = p.selling_paise ? p.selling_paise - p.unit_paise : null;
  const maxAllowed = Math.max(1, Math.min(max, p.stock));
  return (
    <tr>
      <Td>
        <div className="font-medium">{p.name}</div>
        <div className="text-xs text-muted-foreground">{p.category}</div>
      </Td>
      <Td>{inr(p.retail_paise)}</Td>
      <Td className="font-semibold text-primary">{inr(p.unit_paise)}</Td>
      <Td>{p.stock > 0 ? p.stock : <Badge tone="danger">Out of stock</Badge>}</Td>
      <Td>
        <form
          className="flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            sp.mutate();
          }}
        >
          <input
            aria-label="Selling price in rupees"
            className={`${inputCls} w-24 py-1.5`}
            placeholder="₹"
            value={price}
            onChange={(e) => setPriceV(e.target.value)}
          />
          <button className={btnGhost} disabled={sp.isPending || !price.trim()}>
            Save
          </button>
        </form>
        <div className="mt-1 text-xs text-muted-foreground">
          Range {inr(p.min_resale_paise ?? p.wholesale_paise)}
          {p.max_resale_paise ? ` – ${inr(p.max_resale_paise)}` : "+"}
        </div>
      </Td>
      <Td className={margin != null && margin < 0 ? "text-destructive" : ""}>
        {margin == null ? "—" : inr(margin)}
      </Td>
      <Td>
        <form
          className="flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            const qCheck = validateBulkQuantity(qty, p.stock, max);
            if (!qCheck.ok) {
              toast.error(qCheck.reason);
              return;
            }
            if (
              window.confirm(
                `Buy ${qCheck.qty} × ${p.name} for ${inr(p.unit_paise * qCheck.qty)} from your wallet?`,
              )
            ) {
              b.mutate(qCheck.qty);
            }
          }}
        >
          <input
            aria-label="Quantity"
            type="number"
            min={1}
            max={maxAllowed}
            disabled={p.stock < 1}
            className={`${inputCls} w-16 py-1.5`}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
          <button className={btn} disabled={b.isPending || p.stock < 1}>
            Buy
          </button>
        </form>
      </Td>
    </tr>
  );
}
