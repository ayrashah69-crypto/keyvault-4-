import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  adminStats,
  adminUsers,
  setUserStatus,
  adminMemberships,
  reviewMembership,
  adminPlans,
  updatePlan,
  adminProducts,
  upsertProduct,
  deleteProduct,
  importKeys,
  adminKeys,
  revokeKey,
  adminOrders,
  refundOrder,
  adminDeposits,
  reviewDeposit,
  adminTransactions,
  adminTickets,
  closeTicket,
  adminAudit,
} from "@/lib/admin.functions";
import { replyTicket } from "@/lib/app.functions";
import { adminPayments, adminReconcilePayment } from "@/lib/payments.functions";
import { viewDepositProof } from "@/lib/proofs.functions";
import {
  Panel,
  Stat,
  StatusBadge,
  Table,
  Td,
  Empty,
  ErrorBox,
  Rows,
  btn,
  btnGhost,
  inputCls,
  fmtDate,
} from "./ui";
import { ProofPreviewModal } from "./ProofPreviewModal";
import { ThreadView } from "./sections";
import { inr, toPaise } from "@/lib/money";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");
const PAGE = 20;

/** Search + status filter + pagination over a loaded list. */
function useList<T>(rows: T[] | undefined, text: (r: T) => string, status?: (r: T) => string) {
  const [q, setQ] = useState("");
  const [s, setS] = useState("all");
  const [page, setPage] = useState(0);
  const filtered = useMemo(
    () =>
      (rows ?? []).filter(
        (r) =>
          (!q || text(r).toLowerCase().includes(q.toLowerCase())) &&
          (s === "all" || !status || status(r) === s),
      ),
    [rows, q, s],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const statuses = useMemo(() => (status ? [...new Set((rows ?? []).map(status))] : []), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const p = Math.min(page, pages - 1);
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <input
        aria-label="Search"
        placeholder="Search…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(0);
        }}
        className={`${inputCls} max-w-56 py-2`}
      />
      {status && (
        <select
          aria-label="Filter by status"
          value={s}
          onChange={(e) => {
            setS(e.target.value);
            setPage(0);
          }}
          className={`${inputCls} w-auto py-2`}
        >
          <option value="all">All statuses</option>
          {statuses.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      )}
    </div>
  );
  const pager = filtered.length > PAGE && (
    <div className="mt-4 flex items-center justify-end gap-2 text-sm">
      <button className={btnGhost} disabled={p === 0} onClick={() => setPage(p - 1)}>
        Previous
      </button>
      <span className="text-muted-foreground">
        Page {p + 1} of {pages}
      </span>
      <button className={btnGhost} disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>
        Next
      </button>
    </div>
  );
  return {
    items: filtered.slice(p * PAGE, p * PAGE + PAGE),
    total: filtered.length,
    toolbar,
    pager,
  };
}

function Loadable({
  q,
  children,
}: {
  q: { isLoading: boolean; error: unknown };
  children: ReactNode;
}) {
  if (q.isLoading) return <Rows n={5} />;
  if (q.error) return <ErrorBox error={q.error} />;
  return <>{children}</>;
}

function useAct<V>(fn: (v: V) => Promise<unknown>, keys: string[], msg: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast.success(msg);
      keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: err,
  });
}
const ask = (label: string) => (typeof window === "undefined" ? null : window.prompt(label, ""));
type Named = { profiles?: { username: string | null } | null };
const who = (r: Named) => r.profiles?.username ?? "—";

export function AdminOverview() {
  const fn = useServerFn(adminStats);
  const q = useQuery({ queryKey: ["a-stats"], queryFn: () => fn() });
  const d = q.data;
  return (
    <Loadable q={q}>
      {d && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat i={0} label="Users" value={d.users} />
          <Stat i={1} label="Active resellers" value={d.resellers} />
          <Stat i={2} label="Paid orders" value={d.orders} />
          <Stat i={3} label="Revenue (paid orders)" value={inr(d.revenue)} />
          <Stat i={4} label="Pending deposits" value={d.pendingDeposits} />
          <Stat i={5} label="Pending reseller applications" value={d.pendingMemberships} />
          <Stat i={6} label="Keys in stock" value={d.available} />
          <Stat i={7} label="Open tickets" value={d.openTickets} />
        </div>
      )}
    </Loadable>
  );
}

export function AdminUsers() {
  const fn = useServerFn(adminUsers);
  const set = useServerFn(setUserStatus);
  const q = useQuery({ queryKey: ["a-users"], queryFn: () => fn({ data: { q: "" } }) });
  const act = useAct(
    (v: { userId: string; status: "active" | "suspended" }) => set({ data: v }),
    ["a-users"],
    "Account updated",
  );
  const l = useList(
    q.data,
    (r) => r.username ?? "",
    (r) => r.status,
  );
  return (
    <Panel title={`Users (${l.total})`} action={l.toolbar}>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No users found.</Empty>
        ) : (
          <Table head={["User", "Roles", "Wallet", "Status", "Joined", ""]}>
            {l.items.map((u) => {
              const roles = u.roles.join(", ") || "customer";
              const w = u.wallet_accounts as
                { balance_paise: number } | { balance_paise: number }[] | null;
              const bal = Array.isArray(w) ? w[0]?.balance_paise : w?.balance_paise;
              return (
                <tr key={u.id}>
                  <Td>{u.username ?? "—"}</Td>
                  <Td className="capitalize">{roles}</Td>
                  <Td>{inr(bal ?? 0)}</Td>
                  <Td>
                    <StatusBadge s={u.status} />
                  </Td>
                  <Td>{fmtDate(u.created_at)}</Td>
                  <Td>
                    <button
                      className={btnGhost}
                      disabled={act.isPending}
                      onClick={() =>
                        act.mutate({
                          userId: u.id,
                          status: u.status === "suspended" ? "active" : "suspended",
                        })
                      }
                    >
                      {u.status === "suspended" ? "Reactivate" : "Suspend"}
                    </button>
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}

type Product = Awaited<ReturnType<typeof adminProducts>>[number];
export function AdminProducts() {
  const fn = useServerFn(adminProducts);
  const q = useQuery({ queryKey: ["a-products"], queryFn: () => fn() });
  const [edit, setEdit] = useState<Product | "new" | null>(null);
  const [keysFor, setKeysFor] = useState<string | null>(null);
  const l = useList(
    q.data,
    (r) => `${r.name} ${r.category}`,
    (r) => (r.active ? "active" : "hidden"),
  );
  const keysProduct = q.data?.find((p) => p.id === keysFor) ?? null;
  return (
    <>
      {edit && <ProductForm p={edit === "new" ? null : edit} onDone={() => setEdit(null)} />}
      {keysProduct && <KeysPanel p={keysProduct} onDone={() => setKeysFor(null)} />}
      <Panel
        title={`Products (${l.total})`}
        action={
          <div className="flex flex-wrap gap-2">
            {l.toolbar}
            <button className={btn} onClick={() => setEdit("new")}>
              Add product
            </button>
          </div>
        }
      >
        <Loadable q={q}>
          {l.items.length === 0 ? (
            <Empty>No products yet. Add your first product.</Empty>
          ) : (
            <Table head={["Product", "Category", "Retail", "Wholesale", "Stock", "Status", ""]}>
              {l.items.map((p) => (
                <tr key={p.id}>
                  <Td>{p.name}</Td>
                  <Td>{p.category}</Td>
                  <Td>{inr(p.retail_paise)}</Td>
                  <Td>{inr(p.wholesale_paise)}</Td>
                  <Td>
                    {p.counts["available"] ?? 0} available
                    <span className="block text-xs text-muted-foreground">
                      {p.counts["sold"] ?? 0} sold · {p.counts["revoked"] ?? 0} revoked
                    </span>
                  </Td>
                  <Td>
                    <StatusBadge s={p.active ? "active" : "hidden"} />
                  </Td>
                  <Td>
                    <div className="flex gap-2">
                      <button
                        className={btnGhost}
                        onClick={() => {
                          setKeysFor(p.id);
                          setEdit(null);
                        }}
                      >
                        Keys
                      </button>
                      <button
                        className={btnGhost}
                        onClick={() => {
                          setEdit(p);
                          setKeysFor(null);
                        }}
                      >
                        Edit
                      </button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          {l.pager}
        </Loadable>
      </Panel>
    </>
  );
}

function ProductForm({ p, onDone }: { p: Product | null; onDone: () => void }) {
  const save = useServerFn(upsertProduct);
  const qc = useQueryClient();
  const r = (v: number | null | undefined) => (v == null ? "" : String(v / 100));
  const [f, setF] = useState({
    name: p?.name ?? "",
    slug: p?.slug ?? "",
    category: p?.category ?? "",
    description: p?.description ?? "",
    image_url: p?.image_url ?? "",
    retail: r(p?.retail_paise),
    wholesale: r(p?.wholesale_paise),
    min: r(p?.min_resale_paise),
    max: r(p?.max_resale_paise),
    active: p?.active ?? true,
  });
  const m = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: p?.id,
          name: f.name,
          slug: f.slug,
          category: f.category,
          description: f.description,
          image_url: f.image_url || null,
          retail_paise: toPaise(f.retail),
          wholesale_paise: toPaise(f.wholesale),
          min_resale_paise: f.min ? toPaise(f.min) : null,
          max_resale_paise: f.max ? toPaise(f.max) : null,
          active: f.active,
        },
      }),
    onSuccess: () => {
      toast.success("Product saved");
      qc.invalidateQueries({ queryKey: ["a-products"] });
      onDone();
    },
    onError: err,
  });
  const remove = useServerFn(deleteProduct);
  const del = useMutation({
    mutationFn: () => remove({ data: { productId: p!.id } }),
    onSuccess: () => {
      toast.success("Product deleted");
      qc.invalidateQueries({ queryKey: ["a-products"] });
      onDone();
    },
    onError: err,
  });
  const field = (k: keyof typeof f, label: string, ph = "") => (
    <label className="space-y-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <input
        className={inputCls}
        placeholder={ph}
        value={String(f[k])}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <Panel
      title={p ? `Edit ${p.name}` : "New product"}
      action={
        <button className={btnGhost} onClick={onDone}>
          Cancel
        </button>
      }
    >
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          m.mutate();
        }}
      >
        {field("name", "Name")}
        {field("slug", "Slug", "lowercase-with-dashes")}
        {field("category", "Category")}
        {field("image_url", "Image URL (optional)")}
        {field("retail", "Retail price (₹)")}
        {field("wholesale", "Wholesale price (₹)")}
        {field("min", "Minimum reseller price (₹, optional)")}
        {field("max", "Maximum reseller price (₹, optional)")}
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="text-muted-foreground">Description</span>
          <textarea
            className={inputCls}
            rows={3}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={f.active}
            onChange={(e) => setF({ ...f, active: e.target.checked })}
          />
          Visible in the marketplace
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button className={btn} disabled={m.isPending}>
            {m.isPending ? "Saving…" : "Save product"}
          </button>
          {p && (
            <button
              type="button"
              className={btnGhost}
              disabled={del.isPending}
              onClick={() => {
                if (
                  window.confirm(`Delete ${p.name}? Only possible when it has no keys or orders.`)
                )
                  del.mutate();
              }}
            >
              Delete product
            </button>
          )}
        </div>
      </form>
    </Panel>
  );
}

type ImportResult = Awaited<ReturnType<typeof importKeys>>;
/** Admin key inventory: bulk import (one key per line or CSV) with a full result report; values are never shown. */
function KeysPanel({ p, onDone }: { p: Product; onDone: () => void }) {
  const list = useServerFn(adminKeys);
  const imp = useServerFn(importKeys);
  const rev = useServerFn(revokeKey);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["a-keys", p.id],
    queryFn: () => list({ data: { productId: p.id } }),
  });
  const [text, setText] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["a-keys", p.id] });
    qc.invalidateQueries({ queryKey: ["a-products"] });
    qc.invalidateQueries({ queryKey: ["a-stats"] });
  };
  const parse = (t: string) =>
    t
      .split(/[\r\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  const m = useMutation({
    mutationFn: (keys: string[]) => imp({ data: { productId: p.id, keys } }),
    onSuccess: (r) => {
      setResult(r);
      setText("");
      refresh();
      toast.success(`${r.added} key${r.added === 1 ? "" : "s"} imported`);
    },
    onError: err,
  });
  const revoke = useMutation({
    mutationFn: (keyId: string) => rev({ data: { keyId } }),
    onSuccess: () => {
      toast.success("Key revoked");
      refresh();
    },
    onError: err,
  });
  const lines = parse(text);
  const l = useList(
    q.data,
    (r) => r.key_hint,
    (r) => r.status,
  );
  return (
    <Panel
      title={`Keys — ${p.name}`}
      action={
        <button className={btnGhost} onClick={onDone}>
          Close
        </button>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (lines.length) m.mutate(lines);
        }}
      >
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">
            Paste keys — one per line, or comma-separated (CSV)
          </span>
          <textarea
            aria-label="Keys to import"
            className={`${inputCls} font-mono`}
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button className={btn} disabled={m.isPending || lines.length === 0}>
            {m.isPending
              ? "Importing…"
              : `Import ${lines.length || ""} key${lines.length === 1 ? "" : "s"}`}
          </button>
          <label className="cursor-pointer text-sm text-electric">
            Or choose a .txt / .csv file
            <input
              type="file"
              accept=".txt,.csv,text/plain,text/csv"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f && f.size < 512000) setText(await f.text());
                else if (f) toast.error("File too large (max 500 KB)");
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Keys are encrypted on the server. Duplicates are skipped, existing keys are never
          overwritten.
        </p>
      </form>
      {result && (
        <div role="status" className="mt-4 grid gap-2 rounded-lg border p-4 text-sm sm:grid-cols-5">
          <p>
            <b className="block text-lg">{result.submitted}</b>submitted
          </p>
          <p className="text-primary">
            <b className="block text-lg">{result.added}</b>imported
          </p>
          <p>
            <b className="block text-lg">{result.duplicateInBatch}</b>duplicates in list
          </p>
          <p>
            <b className="block text-lg">{result.alreadyInInventory}</b>already in stock
          </p>
          <p className={result.failed ? "text-destructive" : ""}>
            <b className="block text-lg">{result.failed}</b>invalid
            {result.failedHints.length > 0 && (
              <span className="block text-xs">{result.failedHints.join(", ")}</span>
            )}
          </p>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {p.counts["available"] ?? 0} available · {p.counts["sold"] ?? 0} sold ·{" "}
          {p.counts["revoked"] ?? 0} revoked
        </p>
        {l.toolbar}
      </div>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No keys yet.</Empty>
        ) : (
          <Table head={["Key", "Status", "Added", "Sold", ""]}>
            {l.items.map((k) => (
              <tr key={k.id}>
                <Td className="font-mono text-xs">{k.key_hint}</Td>
                <Td>
                  <StatusBadge s={k.status} />
                </Td>
                <Td>{fmtDate(k.created_at)}</Td>
                <Td>{fmtDate(k.sold_at)}</Td>
                <Td>
                  {k.status === "available" && (
                    <button
                      className={btnGhost}
                      disabled={revoke.isPending}
                      onClick={() => {
                        if (window.confirm("Withdraw this unsold key from sale?"))
                          revoke.mutate(k.id);
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}

export function AdminOrders() {
  const fn = useServerFn(adminOrders);
  const ref = useServerFn(refundOrder);
  const q = useQuery({ queryKey: ["a-orders"], queryFn: () => fn() });
  const act = useAct(
    (v: { orderId: string; note: string }) => ref({ data: v }),
    ["a-orders", "a-tx", "a-stats"],
    "Order refunded to wallet",
  );
  const l = useList(
    q.data,
    (r) => `${r.id} ${who(r)}`,
    (r) => r.status,
  );
  return (
    <Panel title={`Orders & refunds (${l.total})`} action={l.toolbar}>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No orders yet.</Empty>
        ) : (
          <Table
            head={["Reference", "Customer", "Channel", "Items", "Total", "Status", "Date", ""]}
          >
            {l.items.map((o) => (
              <tr key={o.id}>
                <Td className="font-mono text-xs">{o.id.slice(0, 8)}</Td>
                <Td>{who(o)}</Td>
                <Td className="capitalize">{o.channel}</Td>
                <Td>{o.order_items.length}</Td>
                <Td>{inr(o.total_paise)}</Td>
                <Td>
                  <StatusBadge s={o.status} />
                </Td>
                <Td>{fmtDate(o.created_at)}</Td>
                <Td>
                  {o.status === "paid" && (
                    <button
                      className={btnGhost}
                      disabled={act.isPending}
                      onClick={() => {
                        const n = ask("Refund reason (shown in audit log):");
                        if (n !== null) act.mutate({ orderId: o.id, note: n });
                      }}
                    >
                      Refund
                    </button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}

export function AdminDeposits() {
  const fn = useServerFn(adminDeposits);
  const rev = useServerFn(reviewDeposit);
  const viewProof = useServerFn(viewDepositProof);
  const q = useQuery({ queryKey: ["a-deposits"], queryFn: () => fn() });
  const act = useAct(
    (v: { id: string; approve: boolean; note: string }) => rev({ data: v }),
    ["a-deposits", "a-tx", "a-stats"],
    "Deposit reviewed",
  );
  const l = useList(
    q.data,
    (r) => `${r.reference} ${who(r)}`,
    (r) => r.status,
  );
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [preview, setPreview] = useState<{
    open: boolean;
    loading: boolean;
    error: string | null;
    imageUrl: string | null;
    reference: string | null;
  }>({ open: false, loading: false, error: null, imageUrl: null, reference: null });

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
    <Panel title={`Deposit requests (${l.total})`} action={l.toolbar}>
      <ProofPreviewModal
        {...preview}
        onClose={() =>
          setPreview({ open: false, loading: false, error: null, imageUrl: null, reference: null })
        }
      />
      <p className="mb-4 text-sm text-muted-foreground">
        Manual payments. Check the payment reference and proof screenshot in your bank or payment
        account before approving. Approval credits the wallet once.
      </p>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No deposit requests.</Empty>
        ) : (
          <Table
            head={[
              "Customer",
              "Amount",
              "Payment reference",
              "Proof",
              "Status",
              "Note",
              "Submitted",
              "",
            ]}
          >
            {l.items.map((d) => (
              <tr key={d.id}>
                <Td>{who(d)}</Td>
                <Td>{inr(d.amount_paise)}</Td>
                <Td className="font-mono text-xs">{d.reference}</Td>
                <Td>
                  {d.proof_path ? (
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() => openProof(d.id, d.reference)}
                    >
                      View proof
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">None</span>
                  )}
                </Td>
                <Td>
                  <StatusBadge s={d.status} />
                </Td>
                <Td className="text-muted-foreground">{d.admin_note || "—"}</Td>
                <Td>{fmtDate(d.created_at)}</Td>
                <Td>
                  {d.status === "pending" &&
                    (rejectingId === d.id ? (
                      <form
                        className="flex min-w-52 flex-col gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const note = rejectReason.trim();
                          if (!note) return;
                          act.mutate(
                            { id: d.id, approve: false, note },
                            {
                              onSuccess: () => {
                                setRejectingId(null);
                                setRejectReason("");
                              },
                            },
                          );
                        }}
                      >
                        <input
                          aria-label="Rejection reason"
                          placeholder="Reason for rejection"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          required
                          maxLength={500}
                          className={inputCls}
                        />
                        <div className="flex gap-2">
                          <button className={btn} disabled={act.isPending || !rejectReason.trim()}>
                            Confirm reject
                          </button>
                          <button
                            type="button"
                            className={btnGhost}
                            onClick={() => {
                              setRejectingId(null);
                              setRejectReason("");
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          className={btn}
                          disabled={act.isPending}
                          onClick={() => {
                            if (window.confirm(`Credit ${inr(d.amount_paise)} to ${who(d)}?`))
                              act.mutate({ id: d.id, approve: true, note: "" });
                          }}
                        >
                          Approve
                        </button>
                        <button
                          className={btnGhost}
                          disabled={act.isPending}
                          onClick={() => {
                            setRejectingId(d.id);
                            setRejectReason("");
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    ))}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}

export function AdminTransactions() {
  const fn = useServerFn(adminTransactions);
  const q = useQuery({ queryKey: ["a-tx"], queryFn: () => fn() });
  const l = useList(
    q.data,
    (r) => `${r.reference_id ?? ""} ${who(r)}`,
    (r) => r.type,
  );
  return (
    <Panel title={`Wallet transactions (${l.total})`} action={l.toolbar}>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No wallet transactions yet.</Empty>
        ) : (
          <Table head={["User", "Type", "Amount", "Balance after", "Reference", "Date"]}>
            {l.items.map((t) => (
              <tr key={t.id}>
                <Td>{who(t)}</Td>
                <Td className="capitalize">{t.type}</Td>
                <Td className={t.amount_paise < 0 ? "text-destructive" : "text-primary"}>
                  {t.amount_paise > 0 ? "+" : ""}
                  {inr(t.amount_paise)}
                </Td>
                <Td>{inr(t.balance_after_paise)}</Td>
                <Td className="font-mono text-xs">{t.reference_id?.slice(0, 13) ?? "—"}</Td>
                <Td>{fmtDate(t.created_at)}</Td>
              </tr>
            ))}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}

export function AdminMemberships() {
  const fn = useServerFn(adminMemberships);
  const rev = useServerFn(reviewMembership);
  const q = useQuery({ queryKey: ["a-members"], queryFn: () => fn() });
  const act = useAct(
    (v: { id: string; action: "approve" | "reject" | "suspend" | "revoke"; note: string }) =>
      rev({ data: v }),
    ["a-members", "a-stats"],
    "Application updated",
  );
  const l = useList(
    q.data,
    (r) => `${who(r)} ${r.payment_reference ?? ""}`,
    (r) => r.status,
  );
  const go = (id: string, action: "approve" | "reject" | "suspend" | "revoke") => {
    const n = action === "approve" ? "" : ask(`Reason to ${action}:`);
    if (n !== null) act.mutate({ id, action, note: n });
  };
  return (
    <Panel title={`Reseller applications (${l.total})`} action={l.toolbar}>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No reseller applications.</Empty>
        ) : (
          <Table head={["Applicant", "Plan", "Fee", "Payment reference", "Status", "Expires", ""]}>
            {l.items.map((m) => (
              <tr key={m.id}>
                <Td>{who(m)}</Td>
                <Td>{(m.membership_plans as { name: string } | null)?.name ?? "—"}</Td>
                <Td>{inr(m.price_paise)}</Td>
                <Td className="font-mono text-xs">{m.payment_reference ?? "—"}</Td>
                <Td>
                  <StatusBadge s={m.status} />
                </Td>
                <Td>{fmtDate(m.expires_at)}</Td>
                <Td>
                  <div className="flex gap-2">
                    {m.status === "pending" && (
                      <>
                        <button
                          className={btn}
                          disabled={act.isPending}
                          onClick={() => go(m.id, "approve")}
                        >
                          Approve
                        </button>
                        <button
                          className={btnGhost}
                          disabled={act.isPending}
                          onClick={() => go(m.id, "reject")}
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {m.status === "active" && (
                      <>
                        <button
                          className={btnGhost}
                          disabled={act.isPending}
                          onClick={() => go(m.id, "suspend")}
                        >
                          Suspend
                        </button>
                        <button
                          className={btnGhost}
                          disabled={act.isPending}
                          onClick={() => go(m.id, "revoke")}
                        >
                          Revoke
                        </button>
                      </>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}

type Plan = Awaited<ReturnType<typeof adminPlans>>[number];
export function AdminPlans() {
  const fn = useServerFn(adminPlans);
  const q = useQuery({ queryKey: ["a-plans"], queryFn: () => fn() });
  return (
    <Panel title="Membership plans & reseller pricing">
      <p className="mb-4 text-sm text-muted-foreground">
        The discount is taken off each product's wholesale price for resellers on that plan.
        Per-product wholesale and min/max resale prices are set under Products.
      </p>
      <Loadable q={q}>
        {(q.data ?? []).length === 0 ? (
          <Empty>No plans configured.</Empty>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {q.data!.map((p) => (
              <PlanCard key={p.id} p={p} />
            ))}
          </div>
        )}
      </Loadable>
      {q.data && q.data.length > 0 && <PriceMatrix plans={q.data} />}
    </Panel>
  );
}

function PriceMatrix({ plans }: { plans: Plan[] }) {
  const fn = useServerFn(adminProducts);
  const q = useQuery({ queryKey: ["a-products"], queryFn: () => fn() });
  const tiers = plans.filter((p) => p.active);
  return (
    <div className="mt-8">
      <h3 className="mb-2 font-semibold">Reseller price per tier</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        What each tier pays per key, and their margin versus your customer (retail) price. Edit
        wholesale prices under Products and discounts above.
      </p>
      <Loadable q={q}>
        {!q.data?.length ? (
          <Empty>No products yet.</Empty>
        ) : (
          <Table head={["Product", "Retail", "Wholesale", ...tiers.map((t) => t.name)]}>
            {q.data.map((p) => (
              <tr key={p.id}>
                <Td>
                  {p.name}
                  {!p.active && (
                    <span className="ml-1 text-xs text-muted-foreground">(hidden)</span>
                  )}
                </Td>
                <Td>{inr(p.retail_paise)}</Td>
                <Td>{inr(p.wholesale_paise)}</Td>
                {tiers.map((t) => {
                  const u =
                    p.wholesale_paise - Math.floor((p.wholesale_paise * t.discount_bps) / 10000);
                  return (
                    <Td key={t.id}>
                      {inr(u)}
                      <div className="text-xs text-primary">+{inr(p.retail_paise - u)}</div>
                    </Td>
                  );
                })}
              </tr>
            ))}
          </Table>
        )}
      </Loadable>
    </div>
  );
}

export function AdminPayments() {
  const fn = useServerFn(adminPayments);
  const rec = useServerFn(adminReconcilePayment);
  const q = useQuery({ queryKey: ["a-payments"], queryFn: () => fn() });
  const act = useAct(
    (orderId: string) => rec({ data: { orderId } }),
    ["a-payments", "a-tx", "a-stats"],
    "Checked with Razorpay",
  );
  const l = useList(
    q.data,
    (r) => `${r.provider_ref} ${r.provider_payment_id ?? ""} ${who(r)}`,
    (r) => r.status,
  );
  return (
    <Panel title={`Online payments (${l.total})`} action={l.toolbar}>
      <p className="mb-4 text-sm text-muted-foreground">
        Razorpay payments. Wallets are credited automatically once Razorpay confirms the payment.
        "Re-check" asks Razorpay for the latest status (reconciliation).
      </p>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No online payments yet.</Empty>
        ) : (
          <Table
            head={[
              "Customer",
              "Amount",
              "Order ID",
              "Payment ID",
              "Status",
              "Wallet entry",
              "Created",
              "",
            ]}
          >
            {l.items.map((p) => (
              <tr key={p.id}>
                <Td>{who(p)}</Td>
                <Td>{inr(p.amount_paise)}</Td>
                <Td className="font-mono text-xs">{p.provider_ref}</Td>
                <Td className="font-mono text-xs">{p.provider_payment_id ?? "—"}</Td>
                <Td>
                  <StatusBadge s={p.status} />
                  {p.failure_reason && (
                    <div className="text-xs text-muted-foreground">{p.failure_reason}</div>
                  )}
                </Td>
                <Td className="font-mono text-xs">{p.wallet_tx_id ? `#${p.wallet_tx_id}` : "—"}</Td>
                <Td>{fmtDate(p.created_at)}</Td>
                <Td>
                  {p.status !== "succeeded" && (
                    <button
                      className={btnGhost}
                      disabled={act.isPending}
                      onClick={() => act.mutate(p.provider_ref)}
                    >
                      Re-check
                    </button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}
function PlanCard({ p }: { p: Plan }) {
  const save = useServerFn(updatePlan);
  const [f, setF] = useState({
    price: String(p.price_paise / 100),
    days: String(p.duration_days),
    disc: String(p.discount_bps / 100),
    bulk: String(p.max_bulk_qty),
    active: p.active,
  });
  const act = useAct(
    () =>
      save({
        data: {
          id: p.id,
          price_paise: toPaise(f.price),
          duration_days: Number(f.days),
          discount_bps: Math.round(Number(f.disc) * 100),
          max_bulk_qty: Number(f.bulk),
          active: f.active,
        },
      }),
    ["a-plans"],
    "Plan saved",
  );
  const n = (k: "price" | "days" | "disc" | "bulk", label: string) => (
    <label className="space-y-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <input
        className={inputCls}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <form
      className="space-y-3 rounded-xl border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        act.mutate(undefined);
      }}
    >
      <h3 className="font-semibold">{p.name}</h3>
      <div className="grid grid-cols-2 gap-3">
        {n("price", "Fee (₹)")}
        {n("days", "Duration (days)")}
        {n("disc", "Discount (%)")}
        {n("bulk", "Max per order")}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={f.active}
          onChange={(e) => setF({ ...f, active: e.target.checked })}
        />
        Open for applications
      </label>
      <button className={btn} disabled={act.isPending}>
        Save
      </button>
    </form>
  );
}

export function AdminTickets() {
  const fn = useServerFn(adminTickets);
  const close = useServerFn(closeTicket);
  const reply = useServerFn(replyTicket);
  const q = useQuery({ queryKey: ["a-tickets"], queryFn: () => fn() });
  const [open, setOpen] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const c = useAct(
    (id: string) => close({ data: { id } }),
    ["a-tickets", "a-stats"],
    "Ticket closed",
  );
  const r = useAct(
    (v: { ticketId: string; body: string }) => reply({ data: v }),
    ["a-tickets"],
    "Reply sent",
  );
  const l = useList(
    q.data,
    (t) => `${t.subject} ${who(t)}`,
    (t) => t.status,
  );
  return (
    <Panel title={`Support tickets (${l.total})`} action={l.toolbar}>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No support tickets.</Empty>
        ) : (
          <ul className="divide-y">
            {l.items.map((t) => (
              <li key={t.id} className="py-3">
                <button
                  className="flex w-full items-center justify-between gap-3 text-left"
                  onClick={() => setOpen(open === t.id ? null : t.id)}
                >
                  <span>
                    <span className="font-medium">{t.subject}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {who(t)} · {fmtDate(t.updated_at)}
                    </span>
                  </span>
                  <StatusBadge s={t.status} />
                </button>
                {open === t.id && (
                  <div className="mt-3 space-y-3">
                    <ThreadView
                      messages={[...t.support_messages].sort((a, b) =>
                        a.created_at.localeCompare(b.created_at),
                      )}
                    />
                    {t.status !== "closed" && (
                      <form
                        className="flex flex-col gap-2 sm:flex-row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          r.mutate({ ticketId: t.id, body }, { onSuccess: () => setBody("") });
                        }}
                      >
                        <input
                          className={inputCls}
                          placeholder="Write a reply…"
                          value={body}
                          onChange={(e) => setBody(e.target.value)}
                        />
                        <button className={btn} disabled={r.isPending || !body.trim()}>
                          Reply
                        </button>
                        <button
                          type="button"
                          className={btnGhost}
                          disabled={c.isPending}
                          onClick={() => c.mutate(t.id)}
                        >
                          Close
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}

export function AdminAudit() {
  const fn = useServerFn(adminAudit);
  const q = useQuery({ queryKey: ["a-audit"], queryFn: () => fn() });
  const l = useList(
    q.data,
    (r) => `${r.action} ${r.resource_type} ${r.resource_id ?? ""}`,
    (r) => r.action.split(".")[0] ?? r.action,
  );
  return (
    <Panel title={`Audit log (${l.total})`} action={l.toolbar}>
      <Loadable q={q}>
        {l.items.length === 0 ? (
          <Empty>No admin actions recorded yet.</Empty>
        ) : (
          <Table head={["Action", "Resource", "Actor", "Details", "Time"]}>
            {l.items.map((a) => (
              <tr key={a.id}>
                <Td className="font-mono text-xs">{a.action}</Td>
                <Td>
                  {a.resource_type}{" "}
                  <span className="font-mono text-xs text-muted-foreground">
                    {a.resource_id?.slice(0, 8)}
                  </span>
                </Td>
                <Td className="font-mono text-xs">{a.actor_id?.slice(0, 8) ?? "system"}</Td>
                <Td className="max-w-64 truncate font-mono text-xs text-muted-foreground">
                  {a.meta && Object.keys(a.meta as object).length ? JSON.stringify(a.meta) : "—"}
                </Td>
                <Td>{fmtDate(a.created_at)}</Td>
              </tr>
            ))}
          </Table>
        )}
        {l.pager}
      </Loadable>
    </Panel>
  );
}
