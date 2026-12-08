import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { SiteLayout, SetupNotice } from "@/components/site/Layout";
import { BuyBox } from "@/components/site/BuyBox";
import { getProduct } from "@/lib/catalog.functions";
import { inr } from "@/lib/money";

const productQuery = (slug: string) =>
  queryOptions({
    queryKey: ["catalog", "product", slug],
    queryFn: () => getProduct({ data: { slug } }),
  });

export const Route = createFileRoute("/product/$id")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(productQuery(params.id)),
  head: ({ loaderData }) => {
    const t = loaderData ? `${loaderData.name} — KeyVault` : "Product — KeyVault";
    const d =
      loaderData?.description?.slice(0, 155) ||
      "Product details for an authorized digital license key.";
    return {
      meta: [
        { title: t },
        { name: "description", content: d },
        { property: "og:title", content: t },
        { property: "og:description", content: d },
        { property: "og:type", content: "product" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: Product,
});

function Product() {
  const { id } = Route.useParams();
  const { data: p } = useSuspenseQuery(productQuery(id));
  const [imgFailed, setImgFailed] = useState(false);
  return (
    <SiteLayout>
      <div className="mx-auto max-w-4xl px-4 py-16">
        <Link to="/marketplace" className="text-sm text-primary">
          ← Back to marketplace
        </Link>
        {!p ? (
          <div className="mt-6">
            <SetupNotice>This product isn't available.</SetupNotice>
          </div>
        ) : (
          <div className="mt-6 grid gap-8 md:grid-cols-2">
            {p.image_url && !imgFailed ? (
              <img
                src={p.image_url}
                alt={p.name}
                className="aspect-video w-full rounded-2xl object-cover"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="grid aspect-video place-items-center rounded-2xl bg-muted text-sm uppercase tracking-wider text-muted-foreground">
                {p.category}
              </div>
            )}
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{p.category}</p>
              <h1 className="mt-1 text-3xl font-bold">{p.name}</h1>
              <p className="mt-4 font-display text-3xl font-bold">{inr(p.retail_paise)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}
              </p>
              <div className="mt-6">
                <BuyBox product={p} />
              </div>
              {p.description && (
                <p className="mt-6 whitespace-pre-line text-muted-foreground">{p.description}</p>
              )}
              <p className="mt-6 text-xs text-muted-foreground">
                Your key appears in your purchases right after the server confirms payment.
              </p>
            </div>
          </div>
        )}
      </div>
    </SiteLayout>
  );
}
