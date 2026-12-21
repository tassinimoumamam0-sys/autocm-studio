"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity as ActivityIcon,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Clock3,
  CloudCog,
  ExternalLink,
  Film,
  Gauge,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Youtube,
} from "lucide-react";
import { Notice, type NoticeState } from "@/components/notice";
import { StatusBadge } from "@/components/status-badge";
import { APP_TIMEZONE, VIDEO_FORMATS } from "@/lib/constants";
import { formatDateTime, formatRelative } from "@/lib/format";
import type {
  Activity,
  Agent,
  EnvCheckItem,
  Job,
  PlannedSlot,
  QuotaInfo,
  YouTubeAccountPublic,
} from "@/lib/types";

export interface DashboardClientProps {
  userName: string;
  agent: Agent;
  youtube: YouTubeAccountPublic | null;
  envItems: EnvCheckItem[];
  envSummary: { ready: number; total: number; allValid: boolean };
  quota: QuotaInfo;
  todayJobs: Job[];
  activities: Activity[];
  plannedSlots: PlannedSlot[];
}

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: APP_TIMEZONE,
      hour: "2-digit",
      hour12: false,
    }).format(new Date()),
  );
  if (hour < 12) return "Bonjour";
  if (hour < 18) return "Bon après-midi";
  return "Bonsoir";
}

const ACTIVITY_STYLES: Record<string, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  error: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
};

function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
        checked ? "bg-brand" : "bg-line-strong"
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-[23px]" : "translate-x-[3px]"
        }`}
      />
    </button>
  );
}

function StatCard({
  icon,
  tint,
  title,
  children,
  action,
}: {
  icon: React.ReactNode;
  tint: string;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="app-card flex flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${tint}`}>{icon}</span>
          <span className="text-[13px] font-medium text-muted">{title}</span>
        </div>
        {action}
      </div>
      <div className="mt-4 flex-1">{children}</div>
    </div>
  );
}

export function DashboardClient({
  userName,
  agent,
  youtube,
  envItems,
  envSummary,
  quota,
  todayJobs,
  activities,
  plannedSlots,
}: DashboardClientProps) {
  const router = useRouter();
  const [generating, setGenerating] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const isActive = Boolean(agent.is_active);
  const connected = Boolean(youtube && !youtube.needs_reconnect);
  const quotaPercent = quota.limit > 0 ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 0;
  const activeJobs = useMemo(
    () => todayJobs.filter((job) => job.status === "queued" || job.status === "generating"),
    [todayJobs],
  );
  const readyCount = envItems.filter((item) => item.valid && (item.configured || item.optional)).length;
  const envPercent = Math.round((readyCount / Math.max(1, envItems.length)) * 100);
  const automationEnvOk = envItems.filter((item) => item.group === "automation").every((item) => item.valid);
  const firstName = userName.split(/\s+/)[0] || userName;

  useEffect(() => {
    if (activeJobs.length === 0) return;
    const timer = window.setInterval(() => router.refresh(), 12_000);
    return () => window.clearInterval(timer);
  }, [activeJobs.length, router]);

  async function handleGenerate() {
    setGenerating(true);
    setNotice(null);
    try {
      const response = await fetch("/api/generate", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (!response.ok || !data.ok) {
        setNotice({ kind: "error", message: data.error || "La génération a échoué." });
      } else {
        setNotice({ kind: "success", message: data.message || "Tâche créée." });
      }
    } catch {
      setNotice({ kind: "error", message: "Impossible de joindre le serveur. Réessayez." });
    } finally {
      setGenerating(false);
      router.refresh();
    }
  }

  async function handleToggleAgent() {
    setToggling(true);
    setNotice(null);
    try {
      const response = await fetch("/api/agent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !isActive }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setNotice({ kind: "error", message: data.error || "Impossible de modifier le statut de l'agent." });
      } else {
        setNotice({
          kind: "info",
          message: !isActive
            ? "Agent activé : il participera aux prochains appels du planificateur."
            : "Agent mis en pause : aucune nouvelle vidéo ne sera générée.",
        });
      }
    } catch {
      setNotice({ kind: "error", message: "Impossible de joindre le serveur. Réessayez." });
    } finally {
      setToggling(false);
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="page-title">
              {greeting()}, {firstName}
            </h1>
            <span
              className={`badge ${
                isActive ? "bg-success-soft text-success" : "bg-warning-soft text-warning"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-success" : "bg-warning"}`} />
              {isActive ? "Agent actif" : "Agent en pause"}
            </span>
          </div>
          <p className="page-subtitle">
            Pilotez votre chaîne YouTube automatisée : script, rendu cloud et publication, sans aucune machine locale.
          </p>
        </div>
        <button type="button" onClick={handleGenerate} disabled={generating} className="btn btn-primary h-11 px-5 sm:shrink-0">
          {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {generating ? "Gemini rédige le script…" : "Générer maintenant"}
        </button>
      </div>

      {notice ? <Notice notice={notice} onClose={() => setNotice(null)} /> : null}

      {!youtube ? (
        <div className="app-card flex flex-col items-start justify-between gap-4 border-brand/25 bg-gradient-to-r from-brand-soft via-surface to-surface p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
              <Youtube className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">Première étape : connectez votre chaîne YouTube</p>
              <p className="mt-0.5 text-sm text-muted">
                AutoCM a besoin d&apos;une chaîne autorisée via Google OAuth pour publier les vidéos générées.
              </p>
            </div>
          </div>
          <Link href="/accounts" className="btn btn-primary shrink-0">
            Connecter YouTube
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : youtube.needs_reconnect ? (
        <div className="app-card flex flex-col items-start justify-between gap-4 border-danger/25 bg-danger-soft/60 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
            <div>
              <p className="text-sm font-semibold text-foreground">Reconnexion YouTube requise</p>
              <p className="mt-0.5 text-sm text-muted">
                {youtube.last_error || "La connexion à votre chaîne a expiré ou a été révoquée."}
              </p>
            </div>
          </div>
          <Link href="/accounts" className="btn btn-primary shrink-0">
            Reconnecter
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<Bot className="h-[18px] w-[18px]" />}
          tint={isActive ? "bg-brand-soft text-brand" : "bg-warning-soft text-warning"}
          title="Statut de l'agent"
          action={
            <Switch
              checked={isActive}
              onChange={handleToggleAgent}
              disabled={toggling}
              label={isActive ? "Mettre l'agent en pause" : "Activer l'agent"}
            />
          }
        >
          <p className="text-xl font-semibold tracking-tight text-foreground">{isActive ? "Actif" : "En pause"}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {isActive
              ? "Prêt pour « Générer maintenant » et le planificateur."
              : "Aucune génération automatique ni manuelle possible."}
          </p>
        </StatCard>

        <StatCard
          icon={<Youtube className="h-[18px] w-[18px]" />}
          tint={connected ? "bg-danger/10 text-danger" : "bg-surface-strong text-muted"}
          title="Chaîne YouTube"
          action={
            <Link href="/accounts" className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
              Gérer <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          <p className="truncate text-[17px] font-semibold tracking-tight text-foreground" title={youtube?.channel_title}>
            {youtube ? youtube.channel_title : "Non connectée"}
          </p>
          <p className="mt-1 truncate text-xs text-muted">
            {youtube
              ? youtube.needs_reconnect
                ? "Tokens à renouveler"
                : `Connectée le ${formatDateTime(youtube.connected_at, { withTime: false })}`
              : "Autorisez AutoCM via Google OAuth."}
          </p>
        </StatCard>

        <StatCard
          icon={<Gauge className="h-[18px] w-[18px]" />}
          tint="bg-info-soft text-info"
          title="Quota du jour"
        >
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-foreground">{quota.used}</span>
            <span className="text-sm text-muted">/ {quota.limit} vidéos</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-strong">
            <div
              className={`h-full rounded-full transition-all ${quotaPercent >= 100 ? "bg-warning" : "bg-brand"}`}
              style={{ width: `${quotaPercent}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            {quota.remaining > 0
              ? `${quota.remaining} génération${quota.remaining > 1 ? "s" : ""} restante${quota.remaining > 1 ? "s" : ""} · reset minuit (UTC+1)`
              : "Quota atteint · réinitialisation à minuit (UTC+1)"}
          </p>
        </StatCard>

        <StatCard
          icon={<CloudCog className="h-[18px] w-[18px]" />}
          tint={automationEnvOk ? "bg-brand-soft text-brand" : "bg-warning-soft text-warning"}
          title="Moteur de rendu"
        >
          <p className="text-[17px] font-semibold tracking-tight text-foreground">GitHub Actions</p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
            <span className={`h-1.5 w-1.5 rounded-full ${automationEnvOk ? "bg-success" : "bg-warning"}`} />
            {automationEnvOk ? "Clés d'automatisation prêtes" : "Clés d'automatisation à compléter"}
          </p>
          <p className="mt-1 text-xs text-muted">FFmpeg · edge-tts · YouTube API v3</p>
        </StatCard>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="app-card">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 className="section-title flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-brand" />
                  Publications du jour
                </h2>
                <p className="mt-0.5 text-xs text-muted">Tâches créées ou publiées aujourd&apos;hui (heure du Bénin).</p>
              </div>
              <Link href="/queue" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand hover:underline">
                Toute la file <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {todayJobs.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-muted text-muted">
                  <Film className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-foreground">Aucune vidéo aujourd&apos;hui</p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">
                  {connected && isActive
                    ? "Cliquez sur « Générer maintenant » ou laissez le planificateur quotidien lancer la prochaine vidéo."
                    : "Connectez votre chaîne et activez l'agent pour lancer votre première publication."}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {todayJobs.slice(0, 5).map((job) => (
                  <li key={job.id} className="flex flex-col gap-2.5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={job.status} />
                        <span className="text-[11px] text-muted" suppressHydrationWarning>
                          {job.status === "published" && job.published_at
                            ? `Publiée à ${formatRelative(job.published_at)}`
                            : `Créée à ${formatRelative(job.created_at)}`}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-1 text-sm font-semibold text-foreground" title={job.title}>
                        {job.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {VIDEO_FORMATS[job.video_format].label} {VIDEO_FORMATS[job.video_format].ratio} ·{" "}
                        {job.mode === "auto" ? "Publication automatique" : "Validation manuelle"}
                      </p>
                      {job.status === "failed" && job.error_message ? (
                        <p className="mt-1 line-clamp-2 text-xs text-danger" title={job.error_message}>
                          {job.error_message}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {job.status === "published" && job.youtube_url ? (
                        <a
                          href={job.youtube_url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-secondary btn-sm"
                        >
                          YouTube <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : job.status === "awaiting_approval" ? (
                        <Link href="/queue" className="btn btn-primary btn-sm">
                          Valider
                        </Link>
                      ) : (
                        <Link href="/queue" className="btn btn-ghost btn-sm">
                          Détails
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="app-card">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 className="section-title flex items-center gap-2">
                  <ActivityIcon className="h-4 w-4 text-brand" />
                  Activité récente
                </h2>
                <p className="mt-0.5 text-xs text-muted">Les derniers événements de votre compte et de votre agent.</p>
              </div>
              {activeJobs.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Loader2 className="h-3 w-3 animate-spin" /> Suivi en direct
                </span>
              ) : null}
            </div>
            {activities.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-muted">Aucune activité enregistrée pour le moment.</div>
            ) : (
              <ul className="divide-y divide-line">
                {activities.slice(0, 8).map((activity) => (
                  <li key={activity.id} className="flex items-start gap-3 px-5 py-3.5">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        ACTIVITY_STYLES[activity.level] ?? ACTIVITY_STYLES.info
                      }`}
                    >
                      <ActivityIcon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm leading-relaxed text-foreground">{activity.message}</p>
                      <p suppressHydrationWarning className="mt-0.5 text-[11px] text-muted">{formatRelative(activity.created_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="app-card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="section-title flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-brand" />
                  État du système
                </h2>
                <span
                  className={`badge ${
                    envSummary.allValid ? "bg-success-soft text-success" : "bg-warning-soft text-warning"
                  }`}
                >
                  {envSummary.allValid ? "Tout est prêt" : "À compléter"}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                {envSummary.ready} / {envSummary.total} variables obligatoires valides · aucune valeur n&apos;est exposée.
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-strong">
                <div
                  className={`h-full rounded-full transition-all ${envSummary.allValid ? "bg-success" : "bg-warning"}`}
                  style={{ width: `${envPercent}%` }}
                />
              </div>
            </div>
            <ul className="divide-y divide-line/80 px-5">
              {envItems.map((item) => {
                const ready = item.valid && (item.configured || item.optional);
                return (
                  <li key={item.key} className="flex items-center justify-between gap-3 py-2.5" title={item.hint}>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">{item.label}</p>
                      <p className="truncate font-mono text-[10px] text-muted">{item.key}</p>
                    </div>
                    {ready ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Configurée" />
                    ) : (
                      <CircleAlert className="h-4 w-4 shrink-0 text-warning" aria-label="Manquante ou invalide" />
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted">
              Les secrets du workflow (<code className="font-mono">APP_URL</code>, <code className="font-mono">CRON_SECRET</code>,{" "}
              <code className="font-mono">PIXABAY_API_KEY</code>) se configurent côté GitHub Actions.
            </p>
          </section>

          <section className="app-card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title flex items-center gap-2">
                <Clock3 className="h-4 w-4 text-brand" />
                Prochains créneaux
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Horaires préférés (heure du Bénin) · le planificateur intégré déclenche la génération quotidienne.
              </p>
            </div>
            <div className="p-5">
              <div className="mb-4 flex flex-wrap gap-2">
                <span className="badge bg-surface-strong text-muted">
                  <Play className="h-3 w-3" /> {agent.mode === "auto" ? "Publication automatique" : "Validation avant publication"}
                </span>
                <span className="badge bg-surface-strong text-muted">
                  <Film className="h-3 w-3" /> {VIDEO_FORMATS[agent.video_format].label}{" "}
                  {VIDEO_FORMATS[agent.video_format].ratio}
                </span>
                {!isActive ? (
                  <span className="badge bg-warning-soft text-warning">
                    <Pause className="h-3 w-3" /> En pause
                  </span>
                ) : null}
              </div>
              {plannedSlots.length === 0 ? (
                <p className="text-xs leading-relaxed text-muted">
                  Aucune heure préférée définie. Ajoutez des créneaux dans les réglages de l&apos;agent.
                </p>
              ) : (
                <ol className="space-y-2.5">
                  {plannedSlots.slice(0, 4).map((slot, index) => (
                    <li key={slot.iso} className="flex items-center gap-3 rounded-xl bg-surface-muted px-3.5 py-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-[11px] font-bold text-brand ring-1 ring-line">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground">{slot.time}</p>
                        <p className="text-[11px] text-muted">
                          {slot.dayLabel} · {slot.dateLabel}
                        </p>
                      </div>
                      <span className="badge bg-surface text-muted ring-1 ring-line">Planifié</span>
                    </li>
                  ))}
                </ol>
              )}
              <Link
                href="/settings"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
              >
                Modifier la fréquence et les horaires <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
