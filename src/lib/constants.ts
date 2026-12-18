import type { LanguageCode, JobStatus, VideoFormat } from "./types";

export const APP_NAME = "AutoCM";
export const APP_TAGLINE = "Studio YouTube autonome";
export const APP_TIMEZONE = "Africa/Porto-Novo";
export const APP_UTC_OFFSET_MINUTES = 60; // Bénin : UTC+1 toute l'année

export const DEFAULT_NICHE =
  "Opportunités locales, énergie solaire, agents IA et visibilité digitale des entreprises au Bénin et en Afrique de l'Ouest.";

export const NICHE_SUGGESTIONS = [
  "Opportunités locales et business au Bénin",
  "Énergie solaire et transition énergétique en Afrique de l'Ouest",
  "Agents IA et automatisation pour les PME africaines",
  "Visibilité digitale des entreprises locales",
];

export const DEFAULT_PREFERRED_TIMES = ["09:00", "18:00"];

export interface VoiceOption {
  id: string;
  label: string;
}

export const LANGUAGES: Record<LanguageCode, { label: string; flag: string }> = {
  fr: { label: "Français", flag: "FR" },
  en: { label: "English", flag: "EN" },
};

export const VOICES: Record<LanguageCode, VoiceOption[]> = {
  fr: [
    { id: "fr-FR-DeniseNeural", label: "Denise — féminine, France" },
    { id: "fr-FR-HenriNeural", label: "Henri — masculine, France" },
    { id: "fr-FR-EloiseNeural", label: "Éloïse — féminine, douce" },
    { id: "fr-CA-SylvieNeural", label: "Sylvie — féminine, Canada" },
  ],
  en: [
    { id: "en-US-AriaNeural", label: "Aria — female, US" },
    { id: "en-US-GuyNeural", label: "Guy — male, US" },
    { id: "en-GB-SoniaNeural", label: "Sonia — female, UK" },
    { id: "en-GB-RyanNeural", label: "Ryan — male, UK" },
  ],
};

export const DEFAULT_VOICES: Record<LanguageCode, string> = {
  fr: "fr-FR-DeniseNeural",
  en: "en-US-AriaNeural",
};

export const VIDEO_FORMATS: Record<
  VideoFormat,
  { label: string; ratio: string; dimensions: string; description: string }
> = {
  vertical: {
    label: "Vertical",
    ratio: "9:16",
    dimensions: "1080 × 1920",
    description: "Shorts, Reels, TikTok",
  },
  horizontal: {
    label: "Horizontal",
    ratio: "16:9",
    dimensions: "1920 × 1080",
    description: "YouTube classique",
  },
};

export const JOB_STATUS_META: Record<
  JobStatus,
  { label: string; tone: "neutral" | "amber" | "blue" | "green" | "red" | "violet" }
> = {
  awaiting_approval: { label: "À valider", tone: "amber" },
  queued: { label: "En file d'attente", tone: "blue" },
  generating: { label: "En cours de génération", tone: "violet" },
  published: { label: "Publiée", tone: "green" },
  failed: { label: "En échec", tone: "red" },
  rejected: { label: "Refusée", tone: "neutral" },
};

export const LIMITS = {
  nicheMin: 10,
  nicheMax: 1200,
  videosPerDayMin: 1,
  videosPerDayMax: 10,
  timesMax: 6,
  jobListMax: 200,
  recentJobs: 5,
  recentActivity: 10,
  activitiesMax: 200,
};

export const TIMEZONE_FALLBACK_LABEL = "Afrique/Porto-Novo (UTC+1)";

export function isLanguageCode(value: string): value is LanguageCode {
  return value === "fr" || value === "en";
}

export function isSupportedVoice(language: LanguageCode, voice: string): boolean {
  return VOICES[language].some((v) => v.id === voice);
}
