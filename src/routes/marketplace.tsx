import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SiteLayout, PageHeader, SetupNotice } from "@/components/site/Layout";
import { BuyBox } from "@/components/site/BuyBox";
import { listProducts } from "@/lib/catalog.functions";
import { filterCatalogProducts } from "@/lib/marketplace-rules";
import { inr } from "@/lib/money";

export const catalogQuery = queryOptions({ queryKey: ["catalog"], queryFn: () => listProducts() });

export const Route = createFileRoute("/marketplace")({
  head: () => ({
    meta: [
      { title: "Marketplace — KeyVault" },
      { name: "description", content: "Browse authorized digital gaming license keys." },
      { property: "og:title", content: "Marketplace — KeyVault" },
      { property: "og:description", content: "Browse authorized digital gaming license keys." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  component: Marketplace,
});

function Marketplace() {
  const { data } = useSuspenseQuery(catalogQuery);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const cats = [...new Set(data.products.map((p) => p.category))];
  const list = filterCatalogProducts(data.products, q, cat);
  const hasFilters = q.trim().length > 0 || cat.length > 0;

  return (
    <SiteLayout>
      <PageHeader
        title="Marketplace"
        subtitle="Authorized digital license keys, delivered after server-confirmed payment."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row">
          <input
            aria-label="Search products"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search products"
            className="flex-1 rounded-lg border border-input bg-secondary/60 px-4 py-3 outline-none focus:border-primary"
          />
          <select
            aria-label="Filter by category"
            value={cat}
            onChange={(e) => setCat(e.target.value)}
            className="rounded-lg border border-input bg-secondary/60 px-4 py-3"
          >
            <option value="">All categories</option>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        {data.error && (
          <SetupNotice>
            The catalog is temporarily unavailable. Please try again shortly.
          </SetupNotice>
        )}
        {!data.error && !list.length && (
          <SetupNotice>
            {hasFilters ? (
              <span className="flex flex-wrap items-center gap-3">
                <span>No products match your filters.</span>
                <button
                  type="button"
                  onClick={() => {
                    setQ("");
                    setCat("");
                  }}
                  className="text-primary underline"
                >
                  Clear filters
                </button>
              </span>
            ) : (
              "No products available right now."
            )}
          </SetupNotice>
        )}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => (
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
      </div>
    </SiteLayout>
  );
}
