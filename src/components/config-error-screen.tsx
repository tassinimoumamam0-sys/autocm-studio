import { AlertTriangle, Database, KeyRound } from "lucide-react";
import { BrandLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export function ConfigErrorScreen({ message }: { message: string }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center px-5 py-10">
      <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden />
      <div className="app-card relative w-full max-w-xl p-7 sm:p-9">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <ThemeToggle />
        </div>
        <div className="mt-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-warning-soft text-warning">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-[-0.03em] text-foreground">Configuration requise</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{message}</p>
        <div className="mt-6 space-y-3 rounded-2xl border border-line bg-surface-muted p-4 text-sm">
          <div className="flex items-start gap-2.5">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <p className="text-muted">
              Renseignez <code className="font-mono text-xs text-foreground">TURSO_DATABASE_URL</code> et{" "}
              <code className="font-mono text-xs text-foreground">TURSO_AUTH_TOKEN</code> dans Vercel, puis redéployez.
              Les tables et index sont créés automatiquement au premier démarrage.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <p className="text-muted">
              Consultez le <code className="font-mono text-xs text-foreground">README.md</code> pour la liste complète
              des variables et leur obtention gratuite.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
