import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useState, type ReactNode } from "react";
import { LogOut, Menu, X, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/site/Layout";
import { useSignOut } from "@/hooks/use-auth";
import { NotificationBell } from "./NotificationBell";

export type NavItem = { id: string; label: string; icon: LucideIcon };

export { useSignOut };

export function Shell({ title, badge, nav, active, onSelect, children, links }: {
  title: string; badge?: string; nav: NavItem[]; active: string; onSelect: (id: string) => void; children: ReactNode;
  links?: { to: "/dashboard" | "/reseller-portal" | "/admin" | "/marketplace"; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const signOut = useSignOut();
  const reduce = useReducedMotion();
  const side = (
    <nav className="flex h-full flex-col gap-1 p-4">
      <div className="mb-6 px-2"><Logo /></div>
      {nav.map((n) => (
        <button key={n.id} onClick={() => { onSelect(n.id); setOpen(false); }}
          className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${active === n.id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}>
          <n.icon className="h-4 w-4" />{n.label}
        </button>
      ))}
      {links && links.length > 0 && <div className="my-3 border-t" />}
      {links?.map((l) => (
        <Link key={l.to} to={l.to} className="rounded-lg px-3 py-2 text-sm text-electric hover:bg-secondary">{l.label} →</Link>
      ))}
      <button onClick={() => signOut()} className="mt-auto flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">
        <LogOut className="h-4 w-4" />Log out
      </button>
    </nav>
  );
  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r bg-background/60 md:block">{side}</aside>
      {open && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur md:hidden" onClick={() => setOpen(false)}>
          <aside className="h-full w-72 border-r bg-background" onClick={(e) => e.stopPropagation()}>{side}</aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-background/75 px-4 backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <button aria-label="Open menu" className="rounded-lg p-2 md:hidden" onClick={() => setOpen(true)}>{open ? <X /> : <Menu />}</button>
            <h1 className="text-lg font-semibold">{title}</h1>
            {badge && <Badge tone="primary">{badge}</Badge>}
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell onNavigate={(dest) => onSelect(dest)} />
          </div>
        </header>
        <motion.main key={active} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="space-y-6 p-4 md:p-8">
          {children}
        </motion.main>
      </div>
    </div>
  );
}

export function Panel({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="glass rounded-2xl p-5">
      {(title || action) && <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

export function Stat({ label, value, i = 0 }: { label: string; value: ReactNode; i?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="glass rounded-2xl p-5">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-2xl font-bold">{value}</p>
    </motion.div>
  );
}

const tones = {
  primary: "bg-primary/15 text-primary", electric: "bg-electric/15 text-electric",
  muted: "bg-muted text-muted-foreground", danger: "bg-destructive/15 text-destructive",
};
export function Badge({ tone = "muted", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${tones[tone]}`}>{children}</span>;
}
export function StatusBadge({ s }: { s: string }) {
  const tone = ["paid", "active", "approved", "succeeded", "available", "answered"].includes(s) ? "primary"
    : ["pending", "open", "reserved"].includes(s) ? "electric"
    : ["failed", "rejected", "revoked", "suspended", "refunded", "expired"].includes(s) ? "danger" : "muted";
  return <Badge tone={tone}>{s}</Badge>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[560px] text-sm">
        <thead><tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">{head.map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className = "" }: { children?: ReactNode; className?: string }) => <td className={`px-2 py-3 align-top ${className}`}>{children}</td>;

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>;
}
export function Rows({ n = 3 }: { n?: number }) {
  return <div className="space-y-2">{Array.from({ length: n }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />)}</div>;
}
export function ErrorBox({ error }: { error: unknown }) {
  return <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error instanceof Error ? error.message : "Couldn't load this section."}</p>;
}

export const inputCls = "w-full rounded-lg border border-input bg-secondary/60 px-3 py-2.5 text-sm outline-none focus:border-primary";
export const btn = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50";
export const btnGhost = "inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition hover:border-primary disabled:opacity-50";
export const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
