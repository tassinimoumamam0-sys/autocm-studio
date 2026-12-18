"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleAlert,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  Youtube,
} from "lucide-react";
import { Notice, type NoticeState } from "@/components/notice";
import { formatDateTime } from "@/lib/format";
import type { EnvCheckItem, YouTubeAccountPublic } from "@/lib/types";

interface AccountsClientProps {
  youtube: YouTubeAccountPublic | null;
  oauthEnvItems: EnvCheckItem[];
  redirectUri: string | null;
  initialNotice: NoticeState | null;
}

export function AccountsClient({ youtube, oauthEnvItems, redirectUri, initialNotice }: AccountsClientProps) {
  const router = useRouter();
  const [notice, setNotice] = useState<NoticeState | null>(initialNotice);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [copied, setCopied] = useState(false);

  const oauthReady = oauthEnvItems.every((item) => item.valid);
  const missingOauth = oauthEnvItems.filter((item) => !item.valid);
  const connected = Boolean(youtube);
  const needsReconnect = Boolean(youtube && Number(youtube.needs_reconnect));

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, "", "/accounts");
    }
  }, []);

  async function copyRedirectUri() {
    if (!redirectUri) return;
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setNotice({ kind: "warning", message: "Copie automatique impossible. Sélectionnez l'URI manuellement." });
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/auth/social/youtube", { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setNotice({ kind: "error", message: data.error || "La déconnexion a échoué." });
      } else {
        setNotice({
          kind: "success",
          message: "Chaîne YouTube déconnectée. Les tokens chiffrés ont été supprimés de Turso.",
        });
        setConfirmDisconnect(false);
      }
    } catch {
      setNotice({ kind: "error", message: "Impossible de joindre le serveur. Réessayez." });
    } finally {
      setDisconnecting(false);
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Mes comptes</h1>
        <p className="page-subtitle">
          Connectez la chaîne YouTube sur laquelle AutoCM publiera les vidéos. L&apos;autorisation passe uniquement par
          Google OAuth 2.0 officiel.
        </p>
      </div>

      {notice ? <Notice notice={notice} onClose={() => setNotice(null)} /> : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <section className="app-card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger/10 text-danger">
                <Youtube className="h-5 w-5" />
              </span>
              <div>
                <h2 className="section-title">Chaîne YouTube</h2>
                <p className="mt-0.5 text-xs text-muted">Publication via YouTube Data API v3</p>
              </div>
            </div>
            <span
              className={`badge ${
                connected && !needsReconnect
                  ? "bg-success-soft text-success"
                  : needsReconnect
                    ? "bg-danger-soft text-danger"
                    : "bg-surface-strong text-muted"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected && !needsReconnect ? "bg-success" : needsReconnect ? "bg-danger" : "bg-muted"
                }`}
              />
              {connected && !needsReconnect ? "Connectée" : needsReconnect ? "Reconnexion requise" : "Non connectée"}
            </span>
          </div>

          <div className="p-5 sm:p-6">
            {connected && youtube ? (
              <div className="space-y-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-line bg-surface-muted">
                    {youtube.channel_thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={youtube.channel_thumbnail}
                        alt={`Avatar de ${youtube.channel_title}`}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-danger">
                        <Youtube className="h-7 w-7" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-semibold tracking-[-0.02em] text-foreground">
                      {youtube.channel_title}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-xs text-muted">ID · {youtube.channel_id}</p>
                    <p className="mt-1 text-xs text-muted">
                      Connectée le {formatDateTime(youtube.connected_at)}
                      {youtube.updated_at ? ` · tokens mis à jour le ${formatDateTime(youtube.updated_at)}` : ""}
                    </p>
                  </div>
                </div>

                {needsReconnect ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                    <div className="min-w-0 text-xs leading-relaxed text-danger">
                      <p className="font-semibold">La connexion doit être renouvelée</p>
                      <p className="mt-0.5 break-words">
                        {youtube.last_error ||
                          "Le token de rafraîchissement a expiré ou a été révoqué. Cliquez sur « Reconnecter » pour réautoriser l'accès."}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-xs leading-relaxed text-success">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                      AutoCM peut publier sur cette chaîne. Le token d&apos;accès est rafraîchi automatiquement avec le
                      refresh token chiffré avant chaque envoi.
                    </p>
                  </div>
                )}

                {!oauthReady ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                      Configuration OAuth incomplète ({missingOauth.map((item) => item.key).join(", ")}). Complétez les
                      variables Vercel avant de reconnecter.
                    </p>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2.5">
                  {oauthReady ? (
                    <a href="/api/auth/social/youtube" className="btn btn-primary">
                      <RefreshCw className="h-4 w-4" />
                      {needsReconnect ? "Reconnecter ma chaîne" : "Reconnecter"}
                    </a>
                  ) : (
                    <button type="button" className="btn btn-primary" disabled>
                      <RefreshCw className="h-4 w-4" /> Reconnecter
                    </button>
                  )}

                  {!confirmDisconnect ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(true)}
                      className="btn btn-ghost text-danger hover:bg-danger-soft hover:text-danger"
                      disabled={disconnecting}
                    >
                      <Unlink className="h-4 w-4" /> Déconnecter
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2">
                      <span className="text-xs font-medium text-danger">Supprimer les tokens de cette chaîne ?</span>
                      <button
                        type="button"
                        onClick={handleDisconnect}
                        disabled={disconnecting}
                        className="btn btn-danger btn-sm"
                      >
                        {disconnecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlink className="h-3.5 w-3.5" />}
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnect(false)}
                        disabled={disconnecting}
                        className="btn btn-ghost btn-sm"
                      >
                        Annuler
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="rounded-2xl border border-dashed border-line-strong bg-surface-muted p-5">
                  <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface text-danger ring-1 ring-line">
                      <Youtube className="h-7 w-7" />
                    </span>
                    <div>
                      <p className="text-base font-semibold text-foreground">Aucune chaîne connectée</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted">
                        Autorisez AutoCM à déposer des vidéos sur votre chaîne YouTube. Vous serez redirigé vers l&apos;écran
                        de consentement Google officiel.
                      </p>
                    </div>
                  </div>
                </div>

                <ol className="space-y-3">
                  {[
                    {
                      title: "Cliquez sur « Connecter ma chaîne YouTube »",
                      text: "Vous quittez AutoCM quelques instants pour accounts.google.com.",
                    },
                    {
                      title: "Choisissez le compte Google propriétaire de la chaîne",
                      text: "Autorisez la gestion des vidéos (upload) et la lecture des informations de la chaîne.",
                    },
                    {
                      title: "C'est terminé",
                      text: "Les tokens sont chiffrés (AES-256-GCM) puis stockés dans Turso. Vous pouvez générer votre première vidéo.",
                    },
                  ].map((step, index) => (
                    <li key={step.title} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
                        {index + 1}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-foreground">{step.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">{step.text}</p>
                      </div>
                    </li>
                  ))}
                </ol>

                {!oauthReady ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning">
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">Configurez d&apos;abord l&apos;OAuth Google côté serveur</p>
                      <p className="mt-0.5">
                        Variables manquantes ou invalides :{" "}
                        <span className="font-mono">{missingOauth.map((item) => item.key).join(", ")}</span>. Ajoutez-les
                        dans Vercel puis redéployez.
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-3">
                  {oauthReady ? (
                    <a href="/api/auth/social/youtube" className="btn btn-primary">
                      <Link2 className="h-4 w-4" /> Connecter ma chaîne YouTube
                    </a>
                  ) : (
                    <button type="button" className="btn btn-primary" disabled>
                      <Link2 className="h-4 w-4" /> Connecter ma chaîne YouTube
                    </button>
                  )}
                  <Link href="/settings" className="btn btn-ghost">
                    Régler l&apos;agent <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="space-y-6">
          <section className="app-card">
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <KeyRound className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 className="section-title">Configuration OAuth Google</h2>
                <p className="mt-0.5 text-xs text-muted">À déclarer dans Google Cloud Console</p>
              </div>
            </div>
            <div className="space-y-4 p-5">
              <div>
                <p className="text-xs font-semibold text-foreground">URI de redirection autorisée exacte</p>
                <div className="mt-2 flex items-stretch gap-2">
                  <code className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-line bg-surface-muted px-3 py-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                    {redirectUri ?? "Définissez NEXT_PUBLIC_APP_URL pour générer l'URI"}
                  </code>
                  <button
                    type="button"
                    onClick={copyRedirectUri}
                    disabled={!redirectUri}
                    className="btn btn-secondary shrink-0 px-3"
                    title="Copier l'URI"
                    aria-label="Copier l'URI de redirection"
                  >
                    {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
                <p className="hint">
                  Type de client OAuth : <strong className="font-semibold text-foreground">Application Web</strong>. L&apos;URI
                  doit correspondre caractère pour caractère (https, sans slash final).
                </p>
              </div>

              <div className="divider" />

              <ul className="space-y-2.5">
                {oauthEnvItems.map((item) => (
                  <li key={item.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[11px] text-foreground">{item.key}</span>
                    {item.valid ? (
                      <span className="inline-flex items-center gap-1 font-medium text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Prête
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-warning">
                        <CircleAlert className="h-3.5 w-3.5" /> Manquante
                      </span>
                    )}
                  </li>
                ))}
              </ul>

              <div className="divider" />

              <ol className="space-y-2 text-xs leading-relaxed text-muted">
                <li>
                  <span className="font-semibold text-foreground">1.</span> Activez{" "}
                  <span className="font-medium text-foreground">YouTube Data API v3</span> dans la bibliothèque d&apos;API.
                </li>
                <li>
                  <span className="font-semibold text-foreground">2.</span> Créez un client OAuth « Application Web » et
                  collez l&apos;URI ci-dessus dans « URI de redirection autorisés ».
                </li>
                <li>
                  <span className="font-semibold text-foreground">3.</span> Ajoutez les scopes{" "}
                  <code className="font-mono text-[10px]">youtube.upload</code> et{" "}
                  <code className="font-mono text-[10px]">youtube.readonly</code>, puis votre compte Google comme testeur si
                  l&apos;application est en mode Test.
                </li>
                <li>
                  <span className="font-semibold text-foreground">4.</span> Renseignez{" "}
                  <code className="font-mono text-[10px]">GOOGLE_CLIENT_ID</code> et{" "}
                  <code className="font-mono text-[10px]">GOOGLE_CLIENT_SECRET</code> dans Vercel.
                </li>
              </ol>

              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              >
                Ouvrir Google Cloud Console <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </section>

          <section className="app-card p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-success-soft text-success">
                <ShieldCheck className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 className="section-title">Sécurité des tokens</h2>
                <p className="mt-0.5 text-xs text-muted">Conçu pour un hébergement serverless</p>
              </div>
            </div>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-muted">
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                <span>
                  <span className="font-medium text-foreground">AES-256-GCM</span> avec clé dérivée de{" "}
                  <code className="font-mono text-[10px]">AUTH_SECRET</code> (HKDF-SHA256), IV aléatoire et tag
                  d&apos;authentification.
                </span>
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                <span>
                  Les tokens ne quittent jamais le serveur : le workflow GitHub reçoit uniquement un{" "}
                  <span className="font-medium text-foreground">access_token temporaire</span> via une route protégée par{" "}
                  <code className="font-mono text-[10px]">CRON_SECRET</code>.
                </span>
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                <span>Rafraîchissement automatique 5 minutes avant expiration ; en cas de révocation, la reconnexion est demandée clairement.</span>
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                <span>La déconnexion révoque le token chez Google (best effort) puis supprime la ligne chiffrée dans Turso.</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
