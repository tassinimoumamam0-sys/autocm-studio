"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[AutoCM] Erreur d'affichage :", error.message);
  }, [error]);

  const looksLikeConfig = /TURSO|AUTH_SECRET|variable|configuration|base de données/i.test(error.message);

  return (
    <div className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="app-card w-full max-w-lg p-7 text-center sm:p-9">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-foreground">Une erreur est survenue</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {looksLikeConfig
            ? "AutoCM n'arrive pas à joindre la base Turso ou une variable d'environnement essentielle manque. Vérifiez la configuration Vercel puis redéployez."
            : "Le serveur n'a pas pu traiter votre demande. Vos données et vos tâches en cours ne sont pas affectées."}
        </p>
        {process.env.NODE_ENV !== "production" ? (
          <pre className="mt-4 max-h-40 overflow-auto rounded-xl border border-line bg-surface-muted p-3 text-left font-mono text-[11px] leading-relaxed text-muted">
            {error.message}
          </pre>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button type="button" onClick={reset} className="btn btn-primary">
            <RefreshCw className="h-4 w-4" /> Réessayer
          </button>
          <Link href="/" className="btn btn-secondary">
            Retour au tableau de bord
          </Link>
        </div>
      </div>
    </div>
  );
}
