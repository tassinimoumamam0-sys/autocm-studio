import { AudioLines, Check, Clapperboard, CloudCog, Sparkles, Youtube } from "lucide-react";
import { BrandLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { AuthForm } from "./auth-form";

interface AuthScreenProps {
  mode: "login" | "register";
  nextPath?: string;
  configIssue?: boolean;
}

const pipeline = [
  { label: "Sujet & script", icon: Sparkles },
  { label: "Voix off & montage", icon: AudioLines },
  { label: "Publication YouTube", icon: Youtube },
];

export function AuthScreen({ mode, nextPath = "/", configIssue = false }: AuthScreenProps) {
  const isRegister = mode === "register";
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="hero-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
      <div
        className="pointer-events-none absolute -left-40 top-1/3 h-96 w-96 rounded-full bg-brand/10 blur-3xl"
        aria-hidden
      />
      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
        <header className="flex items-center justify-between">
          <BrandLogo subtitle />
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface/70 px-3 py-1.5 text-xs font-medium text-muted backdrop-blur sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              100 % cloud · 0 PC allumé
            </span>
            <ThemeToggle />
          </div>
        </header>

        <main className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[1.05fr_0.9fr] lg:gap-16 lg:py-14">
          <section className="hidden lg:block">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand">
              <CloudCog className="h-3.5 w-3.5" />
              Votre studio YouTube fonctionne sans vous
            </div>
            <h1 className="text-balance mt-6 text-[42px] font-semibold leading-[1.08] tracking-[-0.045em] text-foreground xl:text-[50px]">
              Des vidéos prêtes à publier,{" "}
              <span className="bg-gradient-to-r from-brand to-[#c28325] bg-clip-text text-transparent dark:to-accent">
                pendant que vous faites autre chose.
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted">
              AutoCM transforme votre thématique en vidéos YouTube complètes : script rédigé par Gemini, voix off
              naturelle, montage FFmpeg sur GitHub Actions et publication automatique sur votre chaîne.
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              {[
                { title: "Scripts IA", text: "Gemini 2.5 Flash rédige titre, description, tags et texte de voix off." },
                { title: "Rendu cloud", text: "Clips Pixabay libres de droits assemblés en MP4 H.264 / AAC." },
                { title: "Zéro serveur", text: "Tout tourne sur Vercel, Turso et GitHub Actions, gratuitement." },
              ].map((item) => (
                <div key={item.title} className="rounded-2xl border border-line bg-surface/70 p-4 backdrop-blur">
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-brand">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {item.title}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted">{item.text}</p>
                </div>
              ))}
            </div>

            <div className="app-card mt-8 flex items-center gap-2 p-3 sm:gap-3">
              {pipeline.map((step, index) => {
                const Icon = step.icon;
                return (
                  <div key={step.label} className="flex flex-1 items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-surface-muted px-3 py-2.5">
                      <Icon className="h-4 w-4 shrink-0 text-brand" />
                      <span className="truncate text-xs font-semibold text-foreground">{step.label}</span>
                    </div>
                    {index < pipeline.length - 1 ? (
                      <span className="hidden h-px w-4 shrink-0 bg-line-strong sm:block" aria-hidden />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mx-auto w-full max-w-md lg:mx-0 lg:justify-self-end">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-brand-foreground">
                <Clapperboard className="h-5 w-5" />
              </div>
              <div>
                <p className="text-lg font-semibold tracking-[-0.03em] text-foreground">
                  {isRegister ? "Votre studio autonome" : "Content de vous revoir"}
                </p>
                <p className="text-xs text-muted">Automatisation YouTube 100 % cloud</p>
              </div>
            </div>
            <AuthForm mode={mode} nextPath={nextPath} configIssue={configIssue} />
            <p className="mt-4 text-center text-[11px] leading-relaxed text-muted">
              Sessions signées (HMAC-SHA256) et tokens YouTube chiffrés en AES-256-GCM. Aucune clé n&apos;est exposée
              côté navigateur.
            </p>
          </section>
        </main>

        <footer className="flex flex-col items-center justify-between gap-2 border-t border-line/70 pt-5 text-[11px] text-muted sm:flex-row">
          <span>© {new Date().getFullYear()} AutoCM — Studio YouTube autonome</span>
          <span>Next.js · Turso · Gemini · Pixabay · GitHub Actions · YouTube Data API v3</span>
        </footer>
      </div>
    </div>
  );
}
