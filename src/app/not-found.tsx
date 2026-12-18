import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="app-card w-full max-w-md p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <Compass className="h-6 w-6" />
        </div>
        <p className="mt-5 font-mono text-xs font-semibold tracking-[0.2em] text-muted">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-foreground">Page introuvable</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Cette adresse n&apos;existe pas ou a été déplacée. Revenez au tableau de bord pour retrouver votre agent.
        </p>
        <Link href="/" className="btn btn-primary mt-6">
          Retour au tableau de bord
        </Link>
      </div>
    </div>
  );
}
