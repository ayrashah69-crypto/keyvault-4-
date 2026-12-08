import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { SiteLayout, PageHeader, SetupNotice } from "@/components/site/Layout";
import { useSession } from "@/hooks/use-auth";
import { listPlans } from "@/lib/catalog.functions";
import { inr } from "@/lib/money";

export const plansQuery = queryOptions({ queryKey: ["plans"], queryFn: () => listPlans() });

export const Route = createFileRoute("/reseller")({
  head: () => ({
    meta: [
      { title: "Reseller Program — KeyVault" },
      {
        name: "description",
        content: "Join the KeyVault reseller program for wholesale pricing on authorized keys.",
      },
      { property: "og:title", content: "Reseller Program — KeyVault" },
      {
        property: "og:description",
        content: "Wholesale pricing, custom markup and priority support.",
      },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(plansQuery),
  component: Reseller,
});

function Reseller() {
  const { data: plans } = useSuspenseQuery(plansQuery);
  const { session } = useSession();

  return (
    <SiteLayout>
      <PageHeader
        title="Reseller Program"
        subtitle="Buy authorized keys at wholesale and resell within the owner's pricing rules. Membership activates only after payment is verified."
      />
      <div className="mx-auto max-w-6xl px-4 py-14">
        {!plans.length ? (
          <SetupNotice>
            Reseller membership plans are not configured yet. Please check back soon or contact
            support.
          </SetupNotice>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((p, idx) => {
              const featured = plans.length >= 3 && idx === plans.length - 1;
              return (
                <div
                  key={p.id}
                  className={`glass flex flex-col rounded-2xl p-7 transition hover:-translate-y-1 ${featured ? "glow-border" : ""}`}
                >
                  <h3 className="text-xl font-semibold">{p.name}</h3>
                  <p className="mt-4 font-display text-4xl font-bold">{inr(p.price_paise)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {p.duration_days} days · {(p.discount_bps / 100).toFixed(1)}% off wholesale · up
                    to {p.max_bulk_qty} keys/order
                  </p>
                  <ul className="mt-6 flex-1 space-y-3 text-sm">
                    {p.benefits.map((x) => (
                      <li key={x} className="flex gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span>{x}</span>
                      </li>
                    ))}
                  </ul>
                  {session ? (
                    <Link
                      to="/dashboard"
                      search={{ tab: "membership" }}
                      className={`mt-8 block rounded-lg py-3 text-center font-semibold ${featured ? "bg-primary text-primary-foreground" : "border hover:border-primary"}`}
                    >
                      Apply in dashboard
                    </Link>
                  ) : (
                    <Link
                      to="/register"
                      className={`mt-8 block rounded-lg py-3 text-center font-semibold ${featured ? "bg-primary text-primary-foreground" : "border hover:border-primary"}`}
                    >
                      Get started
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="mx-auto max-w-3xl px-4 pb-10 text-sm text-muted-foreground">
        Example: wholesale ₹100, selling price ₹150 → estimated gross margin ₹50. Margin is only
        earned after a successful sale.
      </div>
    </SiteLayout>
  );
}
