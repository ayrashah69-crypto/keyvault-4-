import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Copy, Eye, ShoppingCart, X } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/hooks/use-auth";
import { purchase, revealOrderKeys } from "@/lib/app.functions";
import { canPurchaseProduct } from "@/lib/marketplace-rules";
import { inr } from "@/lib/money";
import { btn, btnGhost } from "@/components/dash/ui";
import { useMe } from "@/components/dash/sections";
import { Turnstile } from "./Turnstile";

type P = { id: string; name: string; slug: string; retail_paise: number; stock: number };

/** Buy flow: all balance/stock checks, charging and key access happen on the server. */
export function BuyBox({ product, compact }: { product: P; compact?: boolean }) {
  const { session, ready } = useSession();
  const [open, setOpen] = useState(false);
  const buttonCls = compact ? `${btn} px-3.5 py-2 text-xs` : btn;
  // Keep the dialog mounted after purchase even if stock refreshes to zero.
  if (open) return <ConfirmDialog product={product} onClose={() => setOpen(false)} />;
  if (product.stock <= 0)
    return (
      <button className={buttonCls} disabled>
        Out of stock
      </button>
    );
  if (!ready)
    return (
      <button className={buttonCls} disabled>
        Buy
      </button>
    );
  if (!session)
    return (
      <Link to="/login" search={{ redirect: `/product/${product.slug}` }} className={buttonCls}>
        <ShoppingCart className="h-4 w-4" />
        Sign in to buy
      </Link>
    );
  return (
    <button className={buttonCls} onClick={() => setOpen(true)}>
      <ShoppingCart className="h-4 w-4" />
      Buy · {inr(product.retail_paise)}
    </button>
  );
}

function ConfirmDialog({ product, onClose }: { product: P; onClose: () => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const buy = useServerFn(purchase);
  const reveal = useServerFn(revealOrderKeys);
  // One idempotency key per confirmation: repeated clicks or retries map to the same order.
  const idem = useRef(crypto.randomUUID());
  const [captcha, setCaptcha] = useState<string>();
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const m = useMutation({
    mutationFn: () =>
      buy({ data: { productId: product.id, qty: 1, idempotencyKey: idem.current, captcha } }),
    onSuccess: () => {
      toast.success("Purchase complete. Your key is ready.");
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["wallet"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["catalog"] });
      qc.invalidateQueries({ queryKey: ["catalog", "product", product.slug] });
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Something went wrong";
      setError(msg);
      setCaptcha(undefined);
      setTurnstileReset((k) => k + 1);
      toast.error(msg, { id: "purchase-error" });
    },
  });
  const keys = useMutation({
    mutationFn: (orderId: string) => reveal({ data: { orderId } }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not load key"),
  });
  const orderId = m.data?.orderId;
  const check = me.data
    ? canPurchaseProduct({
        stock: product.stock,
        qty: 1,
        balancePaise: me.data.balance,
        unitPaise: product.retail_paise,
        userStatus: me.data.status,
      })
    : { ok: true as const };

  async function copyKey(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied");
    } catch {
      toast.error("Couldn't copy key automatically");
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm purchase"
      className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur"
    >
      <div className="glass w-full max-w-md rounded-2xl p-6">
        <div className="mb-4 flex items-start justify-between">
          <h2 className="text-xl font-bold">{orderId ? "Order confirmed" : "Confirm purchase"}</h2>
          <button aria-label="Close" onClick={onClose} disabled={m.isPending}>
            <X className="h-5 w-5" />
          </button>
        </div>
        {!orderId ? (
          <div className="space-y-4">
            <div className="rounded-lg border p-4">
              <p className="font-semibold">{product.name}</p>
              <p className="text-sm text-muted-foreground">1 digital key</p>
              <p className="mt-2 font-display text-2xl font-bold">{inr(product.retail_paise)}</p>
            </div>
            <p className="text-sm text-muted-foreground">
              Paid from your wallet. Balance:{" "}
              <span className="text-foreground">{me.isLoading ? "…" : inr(me.data?.balance)}</span>
            </p>
            {!check.ok && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm"
              >
                {check.reason}
                {check.reason.toLowerCase().includes("balance") && (
                  <>
                    {" "}
                    <Link
                      to="/dashboard"
                      search={{ tab: "wallet" }}
                      className="text-primary underline"
                    >
                      Add funds
                    </Link>
                  </>
                )}
              </p>
            )}
            <Turnstile onToken={setCaptcha} resetKey={turnstileReset} />
            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm"
              >
                {error}
                {error.includes("balance") && (
                  <>
                    {" "}
                    <Link
                      to="/dashboard"
                      search={{ tab: "wallet" }}
                      className="text-primary underline"
                    >
                      Add funds
                    </Link>
                  </>
                )}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button className={btnGhost} onClick={onClose} disabled={m.isPending}>
                Cancel
              </button>
              <button
                className={btn}
                disabled={m.isPending || me.isLoading || !check.ok}
                onClick={() => {
                  setError(null);
                  m.mutate();
                }}
              >
                {m.isPending ? "Processing…" : `Pay ${inr(product.retail_paise)}`}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">
              Order <span className="font-mono">{orderId.slice(0, 8)}</span> for{" "}
              <b>{product.name}</b> is paid.
            </p>
            {keys.data ? (
              <ul className="space-y-2">
                {keys.data.map((k) => (
                  <li key={k.id} className="flex items-center gap-2">
                    <code className="flex-1 break-all rounded bg-muted px-2 py-1 text-sm">
                      {k.value}
                    </code>
                    <button aria-label="Copy key" onClick={() => copyKey(k.value)}>
                      <Copy className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-2">
                <button
                  className={btn}
                  disabled={keys.isPending}
                  onClick={() => keys.mutate(orderId)}
                >
                  <Eye className="h-4 w-4" />
                  {keys.isPending ? "Decrypting…" : "Reveal my key"}
                </button>
                {keys.error && (
                  <p role="alert" className="text-xs text-destructive">
                    {keys.error instanceof Error ? keys.error.message : "Could not reveal key"}
                  </p>
                )}
              </div>
            )}
            <Link
              to="/dashboard"
              search={{ tab: "purchases" }}
              className="block text-sm text-primary"
            >
              View all my purchases →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
