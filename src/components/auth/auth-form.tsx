"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react";

interface AuthFormProps {
  mode: "login" | "register";
  nextPath: string;
  configIssue?: boolean;
}

export function AuthForm({ mode, nextPath, configIssue = false }: AuthFormProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const isRegister = mode === "register";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isRegister) {
      if (name.trim().length < 2) {
        setError("Votre nom doit contenir au moins 2 caractères.");
        return;
      }
      if (password.length < 8) {
        setError("Le mot de passe doit contenir au moins 8 caractères.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Les deux mots de passe ne correspondent pas.");
        return;
      }
    }
    if (!email.trim() || !password) {
      setError("Veuillez renseigner votre e-mail et votre mot de passe.");
      return;
    }

    setLoading(true);
    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const payload = isRegister ? { name: name.trim(), email: email.trim(), password } : { email: email.trim(), password };
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; ok?: boolean };
      if (!response.ok || !data.ok) {
        setError(data.error || "Une erreur est survenue. Réessayez.");
        return;
      }
      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-card w-full p-6 sm:p-8">
      <div className="mb-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand">
          <LockKeyhole className="h-3 w-3" />
          Espace sécurisé
        </span>
        <h2 className="mt-4 text-2xl font-semibold tracking-[-0.03em] text-foreground">
          {isRegister ? "Créez votre studio autonome" : "Bon retour sur AutoCM"}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          {isRegister
            ? "Quelques secondes suffisent pour configurer votre agent de publication."
            : "Connectez-vous pour piloter votre agent et votre chaîne YouTube."}
        </p>
      </div>

      {configIssue ? (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning-soft p-3 text-sm text-warning">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            La base de données n&apos;est pas encore accessible. Vérifiez <code>TURSO_DATABASE_URL</code> et{" "}
            <code>TURSO_AUTH_TOKEN</code> dans les variables d&apos;environnement.
          </span>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft p-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {isRegister ? (
          <div>
            <label htmlFor="name" className="label">
              Nom complet
            </label>
            <input
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              className="input"
              placeholder="Ex. Adjoa Mensah"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={loading}
              required
            />
          </div>
        ) : null}

        <div>
          <label htmlFor="email" className="label">
            Adresse e-mail
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            className="input"
            placeholder="vous@exemple.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            required
          />
        </div>

        <div>
          <label htmlFor="password" className="label">
            Mot de passe
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={isRegister ? "new-password" : "current-password"}
              className="input pr-11"
              placeholder={isRegister ? "8 caractères minimum" : "Votre mot de passe"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
              minLength={isRegister ? 8 : undefined}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground"
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {isRegister ? (
          <div>
            <label htmlFor="confirmPassword" className="label">
              Confirmer le mot de passe
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              className="input"
              placeholder="Retapez votre mot de passe"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={loading}
              required
            />
          </div>
        ) : null}

        <button type="submit" className="btn btn-primary w-full py-3" disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {loading
            ? isRegister
              ? "Création du compte…"
              : "Connexion en cours…"
            : isRegister
              ? "Créer mon compte"
              : "Se connecter"}
          {!loading ? <ArrowRight className="h-4 w-4" /> : null}
        </button>
      </form>

      <div className="mt-6 text-center text-sm text-muted">
        {isRegister ? (
          <>
            Vous avez déjà un compte ?{" "}
            <Link href="/login" className="font-semibold text-brand hover:underline">
              Se connecter
            </Link>
          </>
        ) : (
          <>
            Pas encore de compte ?{" "}
            <Link href="/register" className="font-semibold text-brand hover:underline">
              Créer un compte gratuitement
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
