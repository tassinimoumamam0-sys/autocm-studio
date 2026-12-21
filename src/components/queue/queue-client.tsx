"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  ExternalLink,
  FileText,
  Film,
  Globe2,
  Hash,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { Notice, type NoticeState } from "@/components/notice";
import { StatusBadge } from "@/components/status-badge";
import { LANGUAGES, VIDEO_FORMATS } from "@/lib/constants";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { Agent, Job, JobStatus, PlannedSlot, QuotaInfo } from "@/lib/types";

type FilterKey = "all" | "awaiting_approval" | "queued" | "generating" | "published" | "failed";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "Toutes" },
  { key: "awaiting_approval", label: "À valider" },
  { key: "queued", label: "En file" },
  { key: "generating", label: "En cours" },
  { key: "published", label: "Publiées" },
  { key: "failed", label: "En échec" },
];

interface QueueClientProps {
  jobs: Job[];
  agent: Agent;
  quota: QuotaInfo;
  plannedSlots: PlannedSlot[];
}

export function QueueClient({ jobs, agent, quota, plannedSlots }: QueueClientProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<{ id: string; action: "approve" | "reject" | "retry" } | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const counts = useMemo(() => {
    const base: Record<FilterKey, number> = {
      all: jobs.length,
      awaiting_approval: 0,
      queued: 0,
      generating: 0,
      published: 0,
      failed: 0,
    };
    const tracked: JobStatus[] = ["awaiting_approval", "queued", "generating", "published", "failed"];
    for (const job of jobs) {
      if (tracked.includes(job.status)) base[job.status as FilterKey] += 1;
    }
    return base;
  }, [jobs]);

  const visibleJobs = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (filter !== "all" && job.status !== filter) return false;
      if (!needle) return true;
      return (
        job.title.toLowerCase().includes(needle) ||
        job.description.toLowerCase().includes(needle) ||
        job.voiceover_script.toLowerCase().includes(needle)
      );
    });
  }, [jobs, filter, query]);

  const activeCount = jobs.filter((job) => job.status === "queued" || job.status === "generating").length;

  useEffect(() => {
    if (activeCount === 0) return;
    const timer = window.setInterval(() => router.refresh(), 10_000);
    return () => window.clearInterval(timer);
  }, [activeCount, router]);

  function toggleExpanded(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runAction(job: Job, action: "approve" | "reject" | "retry") {
    setBusy({ id: job.id, action });
    setNotice(null);
    try {
      const response = await fetch(`/api/jobs/${job.id}/${action}`, { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (!response.ok || !data.ok) {
        setNotice({ kind: "error", message: data.error || "L'action a échoué." });
      } else {
        setNotice({ kind: "success", message: data.message || "Action effectuée." });
        setConfirmRejectId(null);
      }
    } catch {
      setNotice({ kind: "error", message: "Impossible de joindre le serveur. Réessayez." });
    } finally {
      setBusy(null);
      router.refresh();
    }
  }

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
        setFilter("all");
      }
    } catch {
      setNotice({ kind: "error", message: "Impossible de joindre le serveur. Réessayez." });
    } finally {
      setGenerating(false);
      router.refresh();
    }
  }

  const emptyMessages: Record<FilterKey, string> = {
    all: "Aucune vidéo pour le moment. Lancez une première génération pour remplir la file.",
    awaiting_approval: "Aucun script en attente de validation.",
    queued: "Aucune tâche en file d'attente.",
    generating: "Aucune vidéo en cours de rendu.",
    published: "Aucune vidéo publiée pour l'instant.",
    failed: "Aucun échec à signaler. 🎉",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Calendrier &amp; file d&apos;attente</h1>
          <p className="page-subtitle">
            Validez les scripts, suivez les rendus cloud et retrouvez chaque publication ou erreur en détail.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="badge bg-surface-strong text-muted">
              <Clock3 className="h-3 w-3" /> {quota.used}/{quota.limit} quota du jour
            </span>
            <span className="badge bg-surface-strong text-muted">
              <Film className="h-3 w-3" /> {VIDEO_FORMATS[agent.video_format].label} {VIDEO_FORMATS[agent.video_format].ratio}
            </span>
            <span className="badge bg-surface-strong text-muted">
              {agent.mode === "auto" ? "Publication automatique" : "Validation avant publication"}
            </span>
          </div>
        </div>
        <button type="button" onClick={handleGenerate} disabled={generating} className="btn btn-primary h-11 px-5 sm:shrink-0">
          {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {generating ? "Gemini rédige…" : "Générer maintenant"}
        </button>
      </div>

      {notice ? <Notice notice={notice} onClose={() => setNotice(null)} /> : null}

      <section className="app-card p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="section-title flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-brand" />
            Créneaux planifiés
          </h2>
          <p className="text-xs text-muted">
            Heure du Bénin (UTC+1) · planificateur Vercel quotidien sur <code className="font-mono">/api/cron</code>
          </p>
        </div>
        {plannedSlots.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            Aucun créneau configuré.{" "}
            <Link href="/settings" className="font-semibold text-brand hover:underline">
              Définir mes horaires
            </Link>
          </p>
        ) : (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            {plannedSlots.slice(0, 6).map((slot) => (
              <div key={slot.iso} className="rounded-xl border border-dashed border-line-strong bg-surface-muted px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-semibold tracking-tight text-foreground">{slot.time}</span>
                  <span className="badge bg-surface text-[10px] text-muted ring-1 ring-line">Planifié</span>
                </div>
                <p className="mt-1 text-[11px] text-muted">
                  {slot.dayLabel} · {slot.dateLabel}
                </p>
              </div>
            ))}
          </div>
        )}
        {!agent.is_active ? (
          <p className="mt-3 text-xs text-warning">
            L&apos;agent est en pause : les appels du planificateur seront ignorés jusqu&apos;à sa réactivation.
          </p>
        ) : null}
      </section>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((item) => {
            const active = filter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-foreground text-background"
                    : "border border-line bg-surface text-muted hover:border-line-strong hover:text-foreground"
                }`}
              >
                {item.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? "bg-background/15 text-background" : "bg-surface-strong text-muted"
                  }`}
                >
                  {counts[item.key]}
                </span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un titre, un script…"
            className="input py-2 pl-9 text-sm"
            aria-label="Rechercher dans les vidéos"
          />
        </div>
      </div>

      {visibleJobs.length === 0 ? (
        <div className="app-card flex flex-col items-center justify-center px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-muted text-muted">
            <FileText className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-semibold text-foreground">
            {query ? "Aucun résultat pour cette recherche" : "Rien à afficher ici"}
          </p>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">
            {query ? "Essayez un autre mot-clé ou réinitialisez les filtres." : emptyMessages[filter]}
          </p>
          {query || filter !== "all" ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
              className="btn btn-secondary btn-sm mt-4"
            >
              Réinitialiser les filtres
            </button>
          ) : (
            <Link href="/settings" className="btn btn-secondary btn-sm mt-4">
              Configurer l&apos;agent
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleJobs.map((job) => {
            const isExpanded = expanded.has(job.id);
            const isBusy = busy?.id === job.id;
            const actionBusy = isBusy ? busy?.action : null;
            const language = LANGUAGES[job.language] ?? LANGUAGES.fr;
            const format = VIDEO_FORMATS[job.video_format] ?? VIDEO_FORMATS.vertical;
            const confirmingReject = confirmRejectId === job.id;

            return (
              <article key={job.id} className="app-card overflow-hidden">
                <div className="p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={job.status} />
                        <span className="badge bg-surface-strong text-muted">
                          <Film className="h-3 w-3" /> {format.label} {format.ratio}
                        </span>
                        <span className="badge bg-surface-strong text-muted">
                          <Globe2 className="h-3 w-3" /> {language.label}
                        </span>
                        <span className="badge bg-surface-strong text-muted">
                          {job.mode === "auto" ? "Automatique" : "Validation"}
                        </span>
                      </div>
                      <h3 className="mt-3 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-foreground">
                        {job.title}
                      </h3>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <span>Créée le {formatDateTime(job.created_at)}</span>
                        <span className="text-muted/60">·</span>
                        <span suppressHydrationWarning>{formatRelative(job.created_at)}</span>
                        {job.published_at ? (
                          <>
                            <span className="text-muted/60">·</span>
                            <span className="font-medium text-success">Publiée le {formatDateTime(job.published_at)}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                      {job.status === "awaiting_approval" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => runAction(job, "approve")}
                            disabled={isBusy}
                            className="btn btn-primary btn-sm"
                          >
                            {actionBusy === "approve" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            Valider et publier
                          </button>
                          {confirmingReject ? (
                            <>
                              <button
                                type="button"
                                onClick={() => runAction(job, "reject")}
                                disabled={isBusy}
                                className="btn btn-danger btn-sm"
                              >
                                {actionBusy === "reject" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                                Confirmer le refus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRejectId(null)}
                                disabled={isBusy}
                                className="btn btn-ghost btn-sm"
                              >
                                Annuler
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRejectId(job.id)}
                              disabled={isBusy}
                              className="btn btn-ghost btn-sm text-danger hover:bg-danger-soft hover:text-danger"
                            >
                              <X className="h-3.5 w-3.5" /> Refuser
                            </button>
                          )}
                        </>
                      ) : null}

                      {job.status === "failed" ? (
                        <button
                          type="button"
                          onClick={() => runAction(job, "retry")}
                          disabled={isBusy}
                          className="btn btn-primary btn-sm"
                        >
                          {actionBusy === "retry" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          Relancer le rendu
                        </button>
                      ) : null}

                      {job.status === "published" && job.youtube_url ? (
                        <a href={job.youtube_url} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                          Voir sur YouTube <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}

                      {job.workflow_url &&
                      (job.status === "failed" || job.status === "generating" || job.status === "published") ? (
                        <a
                          href={job.workflow_url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-secondary btn-sm"
                          title="Ouvrir l'exécution GitHub Actions"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Workflow
                        </a>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => toggleExpanded(job.id)}
                        className="btn btn-secondary btn-sm"
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        {isExpanded ? "Masquer le script" : "Voir le script"}
                      </button>
                    </div>
                  </div>

                  {job.status === "failed" ? (
                    <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-danger">Détail de l&apos;erreur</p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-danger/90">
                          {job.error_message || "Le workflow a échoué sans message d'erreur."}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {job.status === "generating" ? (
                    <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand/25 bg-brand-soft px-4 py-3 text-brand">
                      <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
                      <p className="text-xs leading-relaxed">
                        Rendu en cours sur GitHub Actions : téléchargement des clips Pixabay, voix off, montage FFmpeg puis
                        envoi sur YouTube. Cette page se met à jour automatiquement.
                      </p>
                    </div>
                  ) : null}

                  {job.status === "queued" ? (
                    <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-info/25 bg-info-soft px-4 py-3 text-info">
                      <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
                      <p className="text-xs leading-relaxed">
                        Tâche en file d&apos;attente : le workflow GitHub Actions est déclenché et va démarrer le rendu sous
                        peu.
                      </p>
                    </div>
                  ) : null}

                  {job.status === "rejected" ? (
                    <div className="mt-4 rounded-xl border border-line bg-surface-muted px-4 py-3 text-xs leading-relaxed text-muted">
                      Ce script a été refusé et ne sera pas publié. Le quota correspondant a été libéré.
                    </div>
                  ) : null}

                  {isExpanded ? (
                    <div className="mt-5 space-y-4 rounded-2xl border border-line bg-surface-muted p-4 sm:p-5">
                      <div className="grid gap-4 lg:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Description YouTube</p>
                          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                            {job.description}
                          </p>
                        </div>
                        <div className="space-y-4">
                          <div>
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                              <Hash className="h-3 w-3" /> Tags
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {job.tags.map((tag) => (
                                <span key={tag} className="rounded-full bg-surface px-2.5 py-1 text-[11px] text-muted ring-1 ring-line">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                              Requêtes clips Pixabay (anglais)
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {job.pixabay_search_queries.map((q) => (
                                <span key={q} className="rounded-full bg-surface px-2.5 py-1 font-mono text-[11px] text-muted ring-1 ring-line">
                                  {q}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Voix off</p>
                            <p className="mt-1.5 font-mono text-[11px] text-muted">{job.voice}</p>
                          </div>
                        </div>
                      </div>

                      <div>
                        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                          <FileText className="h-3 w-3" /> Script de voix off
                        </p>
                        <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-4">
                          <p className="whitespace-pre-wrap text-sm leading-7 text-foreground">{job.voiceover_script}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                        <span>
                          ID : <code className="font-mono">{job.id}</code>
                        </span>
                        {job.youtube_video_id ? (
                          <span>
                            YouTube : <code className="font-mono">{job.youtube_video_id}</code>
                          </span>
                        ) : null}
                        {job.started_at ? <span>Rendu démarré : {formatDateTime(job.started_at)}</span> : null}
                        {job.completed_at ? <span>Terminé : {formatDateTime(job.completed_at)}</span> : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {counts.awaiting_approval > 0 && filter !== "awaiting_approval" ? (
        <div className="flex items-center gap-2 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-xs text-warning">
          <Check className="h-4 w-4 shrink-0" />
          {counts.awaiting_approval} script{counts.awaiting_approval > 1 ? "s" : ""} en attente de votre validation.
          <button
            type="button"
            onClick={() => setFilter("awaiting_approval")}
            className="ml-auto cursor-pointer font-semibold underline underline-offset-2"
          >
            Afficher
          </button>
        </div>
      ) : null}
    </div>
  );
}
