import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import {
  LayoutDashboard,
  Users,
  Package,
  ShoppingCart,
  Banknote,
  CreditCard,
  ArrowLeftRight,
  Crown,
  BadgePercent,
  LifeBuoy,
  ScrollText,
  User,
} from "lucide-react";
import { Shell, Rows, ErrorBox } from "@/components/dash/ui";
import { ProfileSection, useMe } from "@/components/dash/sections";
import { SetupNotice } from "@/components/site/Layout";
import {
  AdminOverview,
  AdminUsers,
  AdminProducts,
  AdminOrders,
  AdminDeposits,
  AdminTransactions,
  AdminPayments,
  AdminMemberships,
  AdminPlans,
  AdminTickets,
  AdminAudit,
} from "@/components/dash/admin-sections";

const tabs = [
  "overview",
  "users",
  "products",
  "orders",
  "deposits",
  "payments",
  "transactions",
  "resellers",
  "plans",
  "support",
  "audit",
  "profile",
] as const;

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: (s) => z.object({ tab: z.enum(tabs).optional().catch(undefined) }).parse(s),
  head: () => ({
    meta: [
      { title: "Admin — KeyVault" },
      { name: "description", content: "KeyVault admin panel." },
      { property: "og:title", content: "Admin — KeyVault" },
      { property: "og:description", content: "KeyVault admin panel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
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
  if (!me.data?.isAdmin)
    return (
      <div className="mx-auto max-w-xl space-y-4 p-8">
        <SetupNotice>This area is for administrators only.</SetupNotice>
        <Link to="/dashboard" search={{}} className="text-primary">
          ← Back to dashboard
        </Link>
      </div>
    );
  return (
    <Shell
      title="Admin panel"
      badge="Admin"
      active={tab}
      onSelect={(t) => navigate({ to: "/admin", search: { tab: t as (typeof tabs)[number] } })}
      links={[
        { to: "/dashboard", label: "My dashboard" },
        { to: "/marketplace", label: "Marketplace" },
      ]}
      nav={[
        { id: "overview", label: "Overview", icon: LayoutDashboard },
        { id: "users", label: "Users", icon: Users },
        { id: "products", label: "Products", icon: Package },
        { id: "orders", label: "Orders & refunds", icon: ShoppingCart },
        { id: "deposits", label: "Deposits", icon: Banknote },
        { id: "payments", label: "Online payments", icon: CreditCard },
        { id: "transactions", label: "Wallet transactions", icon: ArrowLeftRight },
        { id: "resellers", label: "Reseller applications", icon: Crown },
        { id: "plans", label: "Plans & pricing", icon: BadgePercent },
        { id: "support", label: "Support", icon: LifeBuoy },
        { id: "audit", label: "Audit log", icon: ScrollText },
        { id: "profile", label: "Profile & settings", icon: User },
      ]}
    >
      {tab === "overview" && <AdminOverview />}
      {tab === "users" && <AdminUsers />}
      {tab === "products" && <AdminProducts />}
      {tab === "orders" && <AdminOrders />}
      {tab === "deposits" && <AdminDeposits />}
      {tab === "payments" && <AdminPayments />}
      {tab === "transactions" && <AdminTransactions />}
      {tab === "resellers" && <AdminMemberships />}
      {tab === "plans" && <AdminPlans />}
      {tab === "support" && <AdminTickets />}
      {tab === "audit" && <AdminAudit />}
      {tab === "profile" && <ProfileSection />}
    </Shell>
  );
}
