"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  Check,
  Clapperboard,
  Clock3,
  FileText,
  Film,
  Globe2,
  Info,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  Zap,
} from "lucide-react";
import { Notice, type NoticeState } from "@/components/notice";
import {
  DEFAULT_VOICES,
  isSupportedVoice,
  LANGUAGES,
  NICHE_SUGGESTIONS,
  VIDEO_FORMATS,
  VOICES,
} from "@/lib/constants";
import type { Agent, AgentMode, LanguageCode, VideoFormat } from "@/lib/types";

interface SettingsClientProps {
  agent: Agent;
}

interface FormState {
  niche: string;
  language: LanguageCode;
  voice: string;
  videosPerDay: number;
  preferredTimes: string[];
  mode: AgentMode;
  videoFormat: VideoFormat;
}

function fromAgent(agent: Agent): FormState {
  const language: LanguageCode = agent.language === "en" ? "en" : "fr";
  return {
    niche: agent.niche,
    language,
    voice: isSupportedVoice(language, agent.voice) ? agent.voice : DEFAULT_VOICES[language],
    videosPerDay: agent.videos_per_day,
    preferredTimes: agent.preferred_times.length > 0 ? agent.preferred_times : ["09:00"],
    mode: agent.mode,
    videoFormat: agent.video_format,
  };
}

function normalizeState(state: FormState): FormState {
  return {
    ...state,
    niche: state.niche.trim(),
    preferredTimes: [...new Set(state.preferredTimes.filter((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)))].sort(),
  };
}

function snapshot(state: FormState): string {
  return JSON.stringify(normalizeState(state));
}

const TIME_SUGGESTIONS = ["07:00", "09:00", "12:00", "15:00", "18:00", "20:00"];

export function SettingsClient({ agent }: SettingsClientProps) {
  const router = useRouter();
  const initial = useMemo(() => fromAgent(agent), [agent]);
  const [isActive, setIsActive] = useState(Boolean(agent.is_active));
  const [statusBusy, setStatusBusy] = useState(false);
  const [form, setForm] = useState<FormState>(initial);
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshot(initial));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const dirty = snapshot(form) !== savedSnapshot;
  const voices = VOICES[form.language];

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleLanguageChange(language: LanguageCode) {
    setForm((current) => ({
      ...current,
      language,
      voice: DEFAULT_VOICES[language],
    }));
  }

  function updateTime(index: number, value: string) {
    setForm((current) => {
      const next = [...current.preferredTimes];
      next[index] = value;
      return { ...current, preferredTimes: next };
    });
  }

  function removeTime(index: number) {
    setForm((current) => {
      if (current.preferredTimes.length <= 1) return current;
      return { ...current, preferredTimes: current.preferredTimes.filter((_, i) => i !== index) };
    });
  }

  function addTime() {
    setForm((current) => {
      if (current.preferredTimes.length >= 6) return current;
      const existing = new Set(current.preferredTimes);
      const candidate = TIME_SUGGESTIONS.find((time) => !existing.has(time)) ?? "12:00";
      return { ...current, preferredTimes: [...current.preferredTimes, candidate] };
    });
  }

  function resetForm() {
    setForm(initial);
    setNotice(null);
  }

  async function handleStatusToggle() {
    const next = !isActive;
    setStatusBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/agent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setNotice({ kind: "error", message: data.error || "Impossible de modifier le statut de l'agent." });
      } else {
        setIsActive(next);
        setNotice({
          kind: "info",
          message: next
            ? "Agent activé. Il peut générer à la demande et répondre au planificateur."
            : "Agent mis en pause. Les appels du planificateur seront ignorés.",
        });
      }
    } catch {
      setNotice({ kind: "error", message: "Impossible de joindre le serveur. Réessayez." });
    } finally {
      setStatusBusy(false);
      router.refresh();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const normalized = normalizeState(form);
    if (normalized.niche.length < 10) {
      setNotice({ kind: "error", message: "La thématique doit contenir au moins 10 caractères." });
      return;
    }
    if (normalized.preferredTimes.length === 0) {
      setNotice({ kind: "error", message: "Ajoutez au moins une heure préférée valide (format HH:MM)." });
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/agent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          niche: normalized.niche,
          language: normalized.language,
          voice: normalized.voice,
          videosPerDay: normalized.videosPerDay,
          preferredTimes: normalized.preferredTimes,
          mode: normalized.mode,
          videoFormat: normalized.videoFormat,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; agent?: Agent };
      if (!response.ok || !data.ok || !data.agent) {
        setNotice({ kind: "error", message: data.error || "L'enregistrement des réglages a échoué." });
        return;
      }
      const next = fromAgent(data.agent);
      setForm(next);
      setSavedSnapshot(snapshot(next));
      setNotice({
        kind: "success",
        message: "Réglages enregistrés. Ils s'appliquent aux prochaines générations et aux prochains appels du planificateur.",
      });
      router.refresh();
    } catch {
      setNotice({ kind: "error", message: "Impossible de joindre le serveur. Réessayez." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Réglages de l&apos;agent</h1>
          <p className="page-subtitle">
            Définissez la ligne éditoriale, le rythme de publication et le niveau de contrôle avant mise en ligne.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {dirty ? (
            <span className="hidden text-xs font-medium text-warning sm:inline-flex">Modifications non enregistrées</span>
          ) : null}
          <button type="submit" className="btn btn-primary h-11 px-5" disabled={saving || !dirty}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>

      {notice ? <Notice notice={notice} onClose={() => setNotice(null)} /> : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section className="app-card p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isActive ? "bg-brand-soft text-brand" : "bg-warning-soft text-warning"
                  }`}
                >
                  <Bot className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="section-title">Statut de l&apos;agent</h2>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                    {isActive
                      ? "Actif : « Générer maintenant » et le planificateur peuvent créer de nouvelles vidéos."
                      : "En pause : toute génération manuelle ou planifiée est bloquée jusqu'à réactivation."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className={`badge ${isActive ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
                  {isActive ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  {isActive ? "Actif" : "En pause"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  aria-label={isActive ? "Mettre l'agent en pause" : "Activer l'agent"}
                  onClick={handleStatusToggle}
                  disabled={statusBusy}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    isActive ? "bg-brand" : "bg-line-strong"
                  }`}
                >
                  <span
                    className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow-sm transition-transform ${
                      isActive ? "translate-x-[23px]" : "translate-x-[3px]"
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>

          <section className="app-card p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Wand2 className="h-5 w-5" />
              </span>
              <div>
                <h2 className="section-title">Ligne éditoriale</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  L'IA Gemini utilise cette thématique pour choisir les sujets et rédiger chaque vidéo.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="niche" className="label">
                Niche / thématique de la chaîne
              </label>
              <textarea
                id="niche"
                className="textarea"
                rows={4}
                maxLength={1200}
                value={form.niche}
                onChange={(event) => update("niche", event.target.value)}
                placeholder="Ex. Opportunités locales, énergie solaire, agents IA et visibilité digitale des entreprises au Bénin…"
                disabled={saving}
              />
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <p className="text-xs text-muted">Soyez précis : public cible, zone géographique, promesse utile.</p>
                <span className="shrink-0 text-[11px] tabular-nums text-muted">{form.niche.length}/1200</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {NICHE_SUGGESTIONS.map((suggestion) => {
                  const active = form.niche.trim() === suggestion;
                  return (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => update("niche", suggestion)}
                      disabled={saving}
                      className={`cursor-pointer rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                        active
                          ? "border-brand/40 bg-brand-soft text-brand"
                          : "border-line bg-surface text-muted hover:border-line-strong hover:text-foreground"
                      }`}
                    >
                      {active ? <Check className="mr-1 inline h-3 w-3" /> : null}
                      {suggestion}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="language" className="label flex items-center gap-1.5">
                  <Globe2 className="h-3.5 w-3.5 text-muted" /> Langue de la vidéo
                </label>
                <select
                  id="language"
                  className="select"
                  value={form.language}
                  onChange={(event) => handleLanguageChange(event.target.value as LanguageCode)}
                  disabled={saving}
                >
                  {(Object.keys(LANGUAGES) as LanguageCode[]).map((code) => (
                    <option key={code} value={code}>
                      {LANGUAGES[code].label}
                    </option>
                  ))}
                </select>
                <p className="hint">Le titre, la description, les tags et la voix off seront dans cette langue.</p>
              </div>
              <div>
                <label htmlFor="voice" className="label flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-muted" /> Voix off (edge-tts)
                </label>
                <select
                  id="voice"
                  className="select"
                  value={form.voice}
                  onChange={(event) => update("voice", event.target.value)}
                  disabled={saving}
                >
                  {voices.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.label}
                    </option>
                  ))}
                </select>
                <p className="hint">Voix neuronale gratuite générée dans le cloud pendant le rendu.</p>
              </div>
            </div>
          </section>

          <section className="app-card p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Clapperboard className="h-5 w-5" />
              </span>
              <div>
                <h2 className="section-title">Format, rythme et horaires</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Choisissez le format de la vidéo et les moments où l&apos;agent doit produire.
                </p>
              </div>
            </div>

            <div>
              <span className="label">Format de la vidéo</span>
              <div className="grid gap-3 sm:grid-cols-2">
                {(Object.keys(VIDEO_FORMATS) as VideoFormat[]).map((key) => {
                  const option = VIDEO_FORMATS[key];
                  const active = form.videoFormat === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => update("videoFormat", key)}
                      disabled={saving}
                      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left transition ${
                        active
                          ? "border-brand/50 bg-brand-soft ring-2 ring-brand/15"
                          : "border-line bg-surface hover:border-line-strong"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          active ? "bg-brand text-brand-foreground" : "bg-surface-strong text-muted"
                        }`}
                      >
                        <Film className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {option.label} <span className="text-muted">({option.ratio})</span>
                          </span>
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                              active ? "border-brand bg-brand text-brand-foreground" : "border-line-strong"
                            }`}
                          >
                            {active ? <Check className="h-2.5 w-2.5" strokeWidth={3.5} /> : null}
                          </span>
                        </span>
                        <span className="mt-1 block text-xs text-muted">
                          {option.dimensions} · {option.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
              <div>
                <label htmlFor="videosPerDay" className="label">
                  Quota de vidéos / jour
                </label>
                <select
                  id="videosPerDay"
                  className="select"
                  value={form.videosPerDay}
                  onChange={(event) => update("videosPerDay", Number(event.target.value))}
                  disabled={saving}
                >
                  {Array.from({ length: 10 }, (_, index) => index + 1).map((count) => (
                    <option key={count} value={count}>
                      {count} vidéo{count > 1 ? "s" : ""} par jour
                    </option>
                  ))}
                </select>
                <p className="hint">Plafond quotidien manuel et automatique. Les échecs sont remboursés.</p>
              </div>

              <div>
                <span className="label flex items-center gap-1.5">
                  <Clock3 className="h-3.5 w-3.5 text-muted" /> Heures préférées (heure du Bénin, UTC+1)
                </span>
                <div className="space-y-2">
                  {form.preferredTimes.map((time, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input
                        type="time"
                        value={time}
                        onChange={(event) => updateTime(index, event.target.value)}
                        className="input max-w-[160px]"
                        disabled={saving}
                        aria-label={`Heure préférée ${index + 1}`}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => removeTime(index)}
                        disabled={saving || form.preferredTimes.length <= 1}
                        className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-line text-muted transition hover:border-danger/30 hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label={`Supprimer l'heure ${time}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={addTime}
                  disabled={saving || form.preferredTimes.length >= 6}
                  className="btn btn-secondary btn-sm mt-2.5"
                >
                  <Plus className="h-3.5 w-3.5" /> Ajouter un créneau ({form.preferredTimes.length}/6)
                </button>
                <p className="hint">
                  Le planificateur intégré (Vercel Cron) appelle{" "}
                  <code className="font-mono text-[10px]">/api/cron</code> chaque jour à 09:00 (heure du Bénin). Ces
                  heures restent une référence pour un cron externe éventuel (cron-job.org). Chaque appel crée une vidéo
                  si l&apos;agent est actif, la chaîne connectée et le quota disponible.
                </p>
              </div>
            </div>
          </section>

          <section className="app-card p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h2 className="section-title">Mode de publication</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Gardez la main sur chaque vidéo ou laissez AutoCM tout publier automatiquement.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {(
                [
                  {
                    value: "approval" as AgentMode,
                    title: "Validation avant publication",
                    badge: "Recommandé",
                    description:
                      "Gemini prépare le titre, la description, les tags et le script. La tâche reste « À valider » dans la file : vous pouvez lire le script, puis valider pour lancer le rendu et la publication (ou refuser, ce qui libère le quota).",
                    icon: ShieldCheck,
                  },
                  {
                    value: "auto" as AgentMode,
                    title: "Publication automatique",
                    badge: "Mains libres",
                    description:
                      "Dès la génération (manuelle ou via /api/cron), le script part immédiatement sur GitHub Actions : clips Pixabay, voix off, montage FFmpeg et upload YouTube sans aucune intervention.",
                    icon: Zap,
                  },
                ] as const
              ).map((option) => {
                const active = form.mode === option.value;
                const Icon = option.icon;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => update("mode", option.value)}
                    disabled={saving}
                    className={`flex w-full cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left transition ${
                      active
                        ? "border-brand/50 bg-brand-soft ring-2 ring-brand/15"
                        : "border-line bg-surface hover:border-line-strong"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        active ? "bg-brand text-brand-foreground" : "bg-surface-strong text-muted"
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{option.title}</span>
                        <span
                          className={`badge ${
                            option.value === "approval" ? "bg-brand-soft text-brand" : "bg-warning-soft text-warning"
                          }`}
                        >
                          {option.badge}
                        </span>
                      </span>
                      <span className="mt-1.5 block text-xs leading-relaxed text-muted">{option.description}</span>
                    </span>
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        active ? "border-brand bg-brand text-brand-foreground" : "border-line-strong"
                      }`}
                    >
                      {active ? <Check className="h-2.5 w-2.5" strokeWidth={3.5} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="app-card flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
            <p className="text-xs text-muted">
              {dirty
                ? "Des modifications ne sont pas encore enregistrées."
                : "Tous les réglages sont enregistrés et à jour."}
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={resetForm} disabled={!dirty || saving} className="btn btn-ghost btn-sm">
                <RotateCcw className="h-3.5 w-3.5" /> Annuler les modifications
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !dirty}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Enregistrer les réglages
              </button>
            </div>
          </div>
        </div>

        <aside className="space-y-6 xl:sticky xl:top-24">
          <section className="app-card p-5">
            <h2 className="section-title flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand" /> Ce qui se passe ensuite
            </h2>
            <ol className="mt-4 space-y-4">
              {[
                {
                  icon: FileText,
                  title: "1. Gemini rédige",
                  text: "Titre, description, tags, script de voix off et requêtes de clips anglaises.",
                },
                {
                  icon: Mic,
                  title: "2. GitHub Actions rend la vidéo",
                  text: "Clips Pixabay, voix edge-tts, sous-titres incrustés et montage FFmpeg H.264 + AAC.",
                },
                {
                  icon: Play,
                  title: "3. YouTube publie",
                  text: "Le workflow obtient un token frais via AutoCM puis dépose la vidéo sur votre chaîne.",
                },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-brand ring-1 ring-line">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-foreground">{step.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{step.text}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="app-card p-5">
            <h2 className="section-title flex items-center gap-2">
              <Info className="h-4 w-4 text-brand" /> Bon à savoir
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
              <li>
                <span className="font-medium text-foreground">Fuseau horaire :</span> les quotas et créneaux sont calés sur
                Africa/Porto-Novo (UTC+1, sans changement d&apos;heure).
              </li>
              <li>
                <span className="font-medium text-foreground">Planificateur :</span> le cron Vercel intégré appelle{" "}
                <code className="break-all font-mono text-[10px]">GET /api/cron</code> chaque jour à 08:00 UTC (09:00 heure
                du Bénin). Pour des horaires personnalisés, cron-job.org peut appeler{" "}
                <code className="break-all font-mono text-[10px]">POST /api/cron</code> avec l&apos;en-tête{" "}
                <code className="font-mono text-[10px]">Authorization: Bearer CRON_SECRET</code>.
              </li>
              <li>
                <span className="font-medium text-foreground">Quota YouTube :</span> chaque upload consomme environ 1 600
                unités sur les 10 000 unités gratuites par jour du projet Google Cloud (soit ~6 uploads/jour maximum côté
                Google).
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </form>
  );
}
