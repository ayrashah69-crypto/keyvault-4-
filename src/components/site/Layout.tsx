import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Menu, X, KeyRound, ChevronDown, LayoutDashboard, UserRound, LogOut } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { useSession, useSignOut } from "@/hooks/use-auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const nav = [
  { to: "/marketplace", label: "Marketplace" },
  { to: "/reseller", label: "Reseller Program" },
  { to: "/contact", label: "Contact" },
] as const;

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/15 text-primary glow-border">
        <KeyRound className="h-4 w-4" />
      </span>
      Key<span className="text-gradient">Vault</span>
    </Link>
  );
}

function displayName(session: Session) {
  const u = session.user;
  return (u.user_metadata?.["username"] as string | undefined) || u.email || "Account";
}

function UserMenu({ session }: { session: Session }) {
  const signOut = useSignOut();
  const name = displayName(session);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-secondary"
        aria-label="Account menu"
      >
        <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/15 text-xs font-bold uppercase text-primary">
          {name.slice(0, 1)}
        </span>
        <span className="max-w-[10rem] truncate">{name}</span>
        <ChevronDown className="h-4 w-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
          {session.user.email}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/dashboard">
            <LayoutDashboard className="h-4 w-4" />
            Dashboard
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/dashboard" search={{ tab: "profile" }}>
            <UserRound className="h-4 w-4" />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void signOut();
          }}
        >
          <LogOut className="h-4 w-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const { session, ready } = useSession();
  const signOut = useSignOut();
  return (
    <header className="sticky top-0 z-40 border-b bg-background/75 backdrop-blur-lg">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
        <Logo />
        <nav className="hidden items-center gap-7 md:flex">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              activeProps={{ className: "!text-primary" }}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden min-w-[9rem] items-center justify-end gap-2 md:flex">
          {!ready ? null : session ? (
            <UserMenu session={session} />
          ) : (
            <>
              <Link to="/login" className="rounded-lg px-4 py-2 text-sm hover:bg-secondary">
                Log in
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:brightness-110"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
        <button
          aria-label="Toggle menu"
          className="rounded-lg p-2 md:hidden"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <div className="border-t px-4 pb-4 md:hidden">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              onClick={() => setOpen(false)}
              className="block py-3 text-base"
            >
              {n.label}
            </Link>
          ))}
          {session ? (
            <div className="mt-2 border-t pt-3">
              <p className="truncate pb-2 text-sm text-muted-foreground">
                Signed in as <span className="text-foreground">{displayName(session)}</span>
              </p>
              <Link to="/dashboard" onClick={() => setOpen(false)} className="block py-3 text-base">
                Dashboard
              </Link>
              <Link
                to="/dashboard"
                search={{ tab: "profile" }}
                onClick={() => setOpen(false)}
                className="block py-3 text-base"
              >
                Profile
              </Link>
              <button
                onClick={() => {
                  setOpen(false);
                  void signOut();
                }}
                className="mt-1 w-full rounded-lg border py-3 text-center"
              >
                Log out
              </button>
            </div>
          ) : ready ? (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="rounded-lg border py-3 text-center"
              >
                Log in
              </Link>
              <Link
                to="/register"
                onClick={() => setOpen(false)}
                className="rounded-lg bg-primary py-3 text-center font-semibold text-primary-foreground"
              >
                Sign up
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-24 border-t">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-muted-foreground">
            A marketplace for digital license keys the owner is authorized to distribute. Not
            affiliated with any game publisher.
          </p>
        </div>
        <div className="space-y-2 text-sm">
          <p className="font-display font-semibold">Platform</p>
          <Link to="/marketplace" className="block text-muted-foreground hover:text-foreground">
            Marketplace
          </Link>
          <Link to="/reseller" className="block text-muted-foreground hover:text-foreground">
            Reseller Program
          </Link>
          <Link to="/contact" className="block text-muted-foreground hover:text-foreground">
            Contact
          </Link>
        </div>
        <div className="space-y-2 text-sm">
          <p className="font-display font-semibold">Legal</p>
          <Link to="/terms" className="block text-muted-foreground hover:text-foreground">
            Terms and Conditions
          </Link>
          <Link to="/privacy" className="block text-muted-foreground hover:text-foreground">
            Privacy Policy
          </Link>
          <Link to="/refund" className="block text-muted-foreground hover:text-foreground">
            Refund Policy
          </Link>
        </div>
      </div>
      <p className="border-t py-5 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} KeyVault
      </p>
    </footer>
  );
}

export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <section className="relative overflow-hidden border-b grid-bg">
      <div className="mx-auto max-w-7xl px-4 py-16">
        <h1 className="text-4xl font-bold md:text-5xl">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-muted-foreground">{subtitle}</p>}
      </div>
    </section>
  );
}

export function SetupNotice({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-electric/40 bg-electric/10 p-4 text-sm text-foreground">
      {children}
    </div>
  );
}
