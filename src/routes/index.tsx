import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ShieldCheck, Zap, Wallet, Store, Percent, Headphones, ChevronDown } from "lucide-react";
import { SiteLayout, SetupNotice } from "@/components/site/Layout";
import { BuyBox } from "@/components/site/BuyBox";
import { catalogQuery } from "@/routes/marketplace";
import { selectFeaturedProducts } from "@/lib/contact-rules";
import { inr } from "@/lib/money";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "KeyVault — Your Digital Gaming Marketplace" },
      {
        name: "description",
        content:
          "Buy authorized digital gaming license keys or join the reseller program for wholesale pricing.",
      },
      { property: "og:title", content: "KeyVault — Your Digital Gaming Marketplace" },
      {
        property: "og:description",
        content: "Authorized digital license keys with instant delivery and a reseller program.",
      },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  component: Home,
});

const steps = [
  { icon: Store, t: "Browse", d: "Pick an authorized digital product from the marketplace." },
  {
    icon: Wallet,
    t: "Pay securely",
    d: "Pay from your wallet. Payments are verified on the server.",
  },
  { icon: Zap, t: "Get your key", d: "Your key appears in My Purchases right after confirmation." },
];
const benefits = [
  { icon: Percent, t: "Wholesale pricing", d: "Members buy at owner-set wholesale prices." },
  {
    icon: ShieldCheck,
    t: "Set your markup",
    d: "Choose a selling price within the allowed range and see your estimated margin.",
  },
  { icon: Headphones, t: "Priority support", d: "Dedicated ticket queue for reseller members." },
];
const faqs = [
  {
    q: "Are the keys authorized?",
    a: "Only products the owner is legally authorized to distribute are listed.",
  },
  {
    q: "When do I receive my key?",
    a: "Immediately after the payment is confirmed by our server.",
  },
  {
    q: "How do I become a reseller?",
    a: "Open the Reseller Program, choose a plan and complete payment. Access activates after verification.",
  },
  {
    q: "Can I get a refund?",
    a: "See the Refund Policy for eligibility. Unused, unrevealed keys may qualify.",
  },
];

function Home() {
  const reduce = useReducedMotion();
  const { data: catalog } = useSuspenseQuery(catalogQuery);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const featured = selectFeaturedProducts(catalog.products, 6);
  const fade = (i = 0) =>
    reduce
      ? { initial: false, animate: { opacity: 1, y: 0 }, transition: { duration: 0 } }
      : {
          initial: { opacity: 0, y: 16 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true },
          transition: { delay: i * 0.08, duration: 0.45 },
        };
  return (
    <SiteLayout>
      <section className="relative overflow-hidden grid-bg">
        <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[480px] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-40 h-72 w-72 rounded-full bg-electric/15 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 py-24 text-center md:py-36">
          <p className="mx-auto inline-flex rounded-full border px-3 py-1 text-xs uppercase tracking-widest text-primary">
            Authorized digital keys
          </p>
          <h1 className="mx-auto mt-6 max-w-4xl text-5xl font-bold leading-tight md:text-7xl">
            Your Digital <span className="text-gradient">Gaming</span> Marketplace.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
            Buy officially authorized digital license keys with server-verified payments and instant
            delivery — or join as a reseller and unlock wholesale pricing.
          </p>
          <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/marketplace"
              className="rounded-xl bg-primary px-7 py-3.5 font-semibold text-primary-foreground transition hover:-translate-y-0.5 hover:brightness-110"
            >
              Explore Marketplace
            </Link>
            <Link
              to="/reseller"
              className="glass rounded-xl px-7 py-3.5 font-semibold transition hover:-translate-y-0.5 hover:border-electric"
            >
              Become a Reseller
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-3xl font-bold">Featured products</h2>
          {featured.length > 0 && (
            <Link to="/marketplace" className="text-sm font-medium text-primary hover:underline">
              Browse all products →
            </Link>
          )}
        </div>
        {featured.length === 0 ? (
          <div className="mt-6">
            <SetupNotice>
              No products have been published yet. Featured items will appear here once the owner
              adds inventory.
            </SetupNotice>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((p) => (
              <div key={p.id} className="glass flex flex-col rounded-2xl p-5">
                <Link to="/product/$id" params={{ id: p.slug }} className="block">
                  {p.image_url && !brokenImages[p.id] ? (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      className="aspect-video w-full rounded-lg object-cover"
                      loading="lazy"
                      onError={() => setBrokenImages((prev) => ({ ...prev, [p.id]: true }))}
                    />
                  ) : (
                    <div className="grid aspect-video place-items-center rounded-lg bg-muted text-xs uppercase tracking-wider text-muted-foreground">
                      {p.category}
                    </div>
                  )}
                  <h3 className="mt-4 font-semibold">{p.name}</h3>
                </Link>
                <p className="text-xs text-muted-foreground">
                  {p.category} · {p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}
                </p>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <span className="font-display text-xl font-bold">{inr(p.retail_paise)}</span>
                  <BuyBox product={p} compact />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-20">
        <h2 className="text-3xl font-bold">How it works</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {steps.map((s, i) => (
            <motion.div
              key={s.t}
              {...fade(i)}
              className="glass rounded-2xl p-6 transition hover:-translate-y-1 hover:glow-border"
            >
              <span className="font-display text-sm text-primary">0{i + 1}</span>
              <s.icon className="mt-3 h-7 w-7 text-electric" />
              <h3 className="mt-4 text-xl font-semibold">{s.t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.d}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pt-20">
        <div className="glass rounded-3xl p-8 md:p-12">
          <h2 className="text-3xl font-bold">Reseller benefits</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {benefits.map((b, i) => (
              <motion.div key={b.t} {...fade(i)}>
                <b.icon className="h-6 w-6 text-primary" />
                <h3 className="mt-3 text-lg font-semibold">{b.t}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{b.d}</p>
              </motion.div>
            ))}
          </div>
          <Link
            to="/reseller"
            className="mt-8 inline-block rounded-xl bg-primary px-6 py-3 font-semibold text-primary-foreground hover:brightness-110"
          >
            View plans
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 pt-20">
        <h2 className="text-center text-3xl font-bold">Frequently asked questions</h2>
        <div className="mt-8 space-y-3">
          {faqs.map((f) => (
            <details key={f.q} className="glass group rounded-xl p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
                {f.q}
                <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
              </summary>
              <p className="mt-3 text-sm text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </SiteLayout>
  );
}
