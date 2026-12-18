"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarClock,
  ChevronRight,
  CloudCog,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Settings2,
  X,
  Youtube,
} from "lucide-react";
import { BrandLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

interface AppShellProps {
  user: { name: string; email: string };
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/queue", label: "Calendrier & file", icon: CalendarClock },
  { href: "/accounts", label: "Mes comptes", icon: Youtube },
  { href: "/settings", label: "Réglages de l'agent", icon: Settings2 },
];

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "A"
  );
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const currentNav = NAV_ITEMS.find((item) =>
    item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // On redirige quand même vers la connexion.
    }
    router.replace("/login");
    router.refresh();
  }

  function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
    return (
      <nav className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-brand-soft text-brand"
                  : "text-muted hover:bg-surface-muted hover:text-foreground"
              }`}
            >
              <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-brand" : "text-muted group-hover:text-foreground"}`} />
              <span>{item.label}</span>
              {active ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand" /> : null}
            </Link>
          );
        })}
      </nav>
    );
  }

  function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-5 pb-5 pt-6">
          <BrandLogo subtitle />
          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface-muted lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Fermer le menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5">
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted/80">Pilotage</p>
          <NavLinks onNavigate={onNavigate} />
        </div>

        <div className="mt-auto space-y-4 p-4">
          <div className="rounded-2xl border border-line bg-surface-muted p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <CloudCog className="h-4 w-4 text-brand" />
              Moteur de rendu cloud
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
              GitHub Actions · FFmpeg · Voix neuronale edge-tts · YouTube Data API v3
            </p>
            <div className="mt-3 flex items-center gap-2 text-[11px] font-medium text-success">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-50" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
              </span>
              Aucun PC local requis
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-strong text-xs font-bold text-brand-foreground">
              {initials(user.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
              <p className="truncate text-[11px] text-muted">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted transition hover:bg-danger-soft hover:text-danger disabled:opacity-50"
              title="Se déconnecter"
              aria-label="Se déconnecter"
            >
              {loggingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[268px] border-r border-line bg-surface lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 cursor-default bg-black/45 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-label="Fermer le menu"
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[86vw] border-r border-line bg-surface shadow-2xl">
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-h-screen flex-col lg:pl-[268px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line/70 bg-background/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface text-foreground lg:hidden"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="lg:hidden">
              <BrandLogo subtitle={false} />
            </div>
            <div className="hidden items-center gap-2 text-sm lg:flex">
              <span className="font-medium text-muted">Espace de travail</span>
              <ChevronRight className="h-3.5 w-3.5 text-muted/60" />
              <span className="font-semibold text-foreground">{currentNav?.label ?? "AutoCM"}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              AutoCM Cloud
            </span>
            <ThemeToggle />
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-strong text-xs font-bold text-brand-foreground lg:hidden">
              {initials(user.name)}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
