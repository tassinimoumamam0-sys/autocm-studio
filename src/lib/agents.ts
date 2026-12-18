import { dbAll, dbGet, dbRun } from "./db";
import { APP_TIMEZONE, DEFAULT_VOICES, isSupportedVoice, LIMITS } from "./constants";
import { getLocalDayBoundsUtc } from "./format";
import type { Agent, AgentMode, LanguageCode, QuotaInfo, VideoFormat } from "./types";

interface AgentRow {
  id: string;
  user_id: string;
  is_active: number;
  niche: string;
  language: string;
  voice: string;
  videos_per_day: number;
  preferred_times: string;
  mode: string;
  video_format: string;
  created_at: string;
  updated_at: string;
}

function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function mapAgentRow(row: AgentRow): Agent {
  const language: LanguageCode = row.language === "en" ? "en" : "fr";
  const voice = isSupportedVoice(language, row.voice) ? row.voice : DEFAULT_VOICES[language];
  return {
    id: row.id,
    user_id: row.user_id,
    is_active: Number(row.is_active) ? 1 : 0,
    niche: row.niche,
    language,
    voice,
    videos_per_day: Number(row.videos_per_day) || 1,
    preferred_times: parseStringArray(row.preferred_times),
    mode: (row.mode === "auto" ? "auto" : "approval") as AgentMode,
    video_format: (row.video_format === "horizontal" ? "horizontal" : "vertical") as VideoFormat,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function getAgentByUserId(userId: string): Promise<Agent | null> {
  const row = await dbGet<AgentRow>("SELECT * FROM agents WHERE user_id = ?", [userId]);
  return row ? mapAgentRow(row) : null;
}

export interface AgentUpdate {
  isActive?: boolean;
  niche?: string;
  language?: LanguageCode;
  voice?: string;
  videosPerDay?: number;
  preferredTimes?: string[];
  mode?: AgentMode;
  videoFormat?: VideoFormat;
}

/** Met à jour les réglages de l'agent (valeurs déjà validées côté API). */
export async function updateAgent(userId: string, patch: AgentUpdate): Promise<Agent> {
  const current = await getAgentByUserId(userId);
  if (!current) {
    throw new Error("Agent introuvable pour cet utilisateur.");
  }
  const language = patch.language ?? current.language;
  let voice = patch.voice ?? current.voice;
  if (!isSupportedVoice(language, voice)) {
    voice = DEFAULT_VOICES[language];
  }
  const next = {
    is_active: patch.isActive === undefined ? current.is_active : patch.isActive ? 1 : 0,
    niche: patch.niche ?? current.niche,
    language,
    voice,
    videos_per_day: patch.videosPerDay ?? current.videos_per_day,
    preferred_times: patch.preferredTimes ?? current.preferred_times,
    mode: patch.mode ?? current.mode,
    video_format: patch.videoFormat ?? current.video_format,
    updated_at: new Date().toISOString(),
  };
  await dbRun(
    `UPDATE agents SET is_active = ?, niche = ?, language = ?, voice = ?, videos_per_day = ?,
     preferred_times = ?, mode = ?, video_format = ?, updated_at = ? WHERE user_id = ?`,
    [
      next.is_active,
      next.niche,
      next.language,
      next.voice,
      next.videos_per_day,
      JSON.stringify(next.preferred_times),
      next.mode,
      next.video_format,
      next.updated_at,
      userId,
    ],
  );
  const updated = await getAgentByUserId(userId);
  if (!updated) throw new Error("Agent introuvable après mise à jour.");
  return updated;
}

/** Nombre de tâches consommant le quota du jour (les échecs et refus sont remboursés). */
export async function countQuotaUsed(userId: string, now: Date = new Date()): Promise<number> {
  const { start, end } = getLocalDayBoundsUtc(now);
  const row = await dbGet<{ count: number }>(
    `SELECT COUNT(*) AS count FROM jobs
     WHERE user_id = ? AND created_at >= ? AND created_at < ? AND status NOT IN ('failed', 'rejected')`,
    [userId, start.toISOString(), end.toISOString()],
  );
  return Number(row?.count ?? 0);
}

export async function getQuotaInfo(agent: Agent, now: Date = new Date()): Promise<QuotaInfo> {
  const used = await countQuotaUsed(agent.user_id, now);
  const limit = agent.videos_per_day;
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    timezone: APP_TIMEZONE,
  };
}

/** Liste des agents actifs (utilisée par le cron multi-comptes). */
export async function listActiveAgents(): Promise<Agent[]> {
  const rows = await dbAll<AgentRow>("SELECT * FROM agents WHERE is_active = 1 ORDER BY created_at ASC");
  return rows.map(mapAgentRow);
}

export async function listAllAgents(): Promise<Agent[]> {
  const rows = await dbAll<AgentRow>("SELECT * FROM agents ORDER BY created_at ASC LIMIT ?", [LIMITS.jobListMax]);
  return rows.map(mapAgentRow);
}
