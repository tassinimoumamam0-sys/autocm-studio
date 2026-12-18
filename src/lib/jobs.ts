import { dbAll, dbGet, dbRun } from "./db";
import { LIMITS } from "./constants";
import type { AgentMode, Job, JobStatus, LanguageCode, VideoFormat } from "./types";

export const JOB_COLUMNS = `id, user_id, title, description, tags, voiceover_script, pixabay_search_queries,
  status, mode, video_format, language, voice, scheduled_for, youtube_video_id, youtube_url,
  error_message, workflow_run_id, workflow_url, created_at, updated_at, started_at, published_at, completed_at`;

interface JobRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  tags: string;
  voiceover_script: string;
  pixabay_search_queries: string;
  status: string;
  mode: string;
  video_format: string;
  language: string;
  voice: string;
  scheduled_for: string | null;
  youtube_video_id: string | null;
  youtube_url: string | null;
  error_message: string | null;
  workflow_run_id: string | null;
  workflow_url: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  published_at: string | null;
  completed_at: string | null;
}

function parseJsonStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function mapJobRow(row: JobRow): Job {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    description: row.description,
    tags: parseJsonStringArray(row.tags),
    voiceover_script: row.voiceover_script,
    pixabay_search_queries: parseJsonStringArray(row.pixabay_search_queries),
    status: row.status as JobStatus,
    mode: (row.mode === "auto" ? "auto" : "approval") as AgentMode,
    video_format: (row.video_format === "horizontal" ? "horizontal" : "vertical") as VideoFormat,
    language: (row.language === "en" ? "en" : "fr") as LanguageCode,
    voice: row.voice,
    scheduled_for: row.scheduled_for ?? null,
    youtube_video_id: row.youtube_video_id ?? null,
    youtube_url: row.youtube_url ?? null,
    error_message: row.error_message ?? null,
    workflow_run_id: row.workflow_run_id ?? null,
    workflow_url: row.workflow_url ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    started_at: row.started_at ?? null,
    published_at: row.published_at ?? null,
    completed_at: row.completed_at ?? null,
  };
}

export async function getJobById(jobId: string): Promise<Job | null> {
  const row = await dbGet<JobRow>(`SELECT ${JOB_COLUMNS} FROM jobs WHERE id = ?`, [jobId]);
  return row ? mapJobRow(row) : null;
}

export async function getJobForUser(userId: string, jobId: string): Promise<Job | null> {
  const row = await dbGet<JobRow>(`SELECT ${JOB_COLUMNS} FROM jobs WHERE id = ? AND user_id = ?`, [jobId, userId]);
  return row ? mapJobRow(row) : null;
}

export async function listJobsForUser(userId: string, limit = LIMITS.jobListMax): Promise<Job[]> {
  const rows = await dbAll<JobRow>(
    `SELECT ${JOB_COLUMNS} FROM jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    [userId, limit],
  );
  return rows.map(mapJobRow);
}

export async function updateJobFields(
  jobId: string,
  fields: Partial<{
    status: JobStatus;
    error_message: string | null;
    workflow_run_id: string | null;
    workflow_url: string | null;
    youtube_video_id: string | null;
    youtube_url: string | null;
    started_at: string | null;
    published_at: string | null;
    completed_at: string | null;
    scheduled_for: string | null;
  }>,
): Promise<void> {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;
  const setSql = entries.map(([key]) => `${key} = ?`).join(", ");
  const args = entries.map(([, value]) => (value === undefined ? null : value));
  await dbRun(`UPDATE jobs SET ${setSql}, updated_at = ? WHERE id = ?`, [
    ...args.map((v) => (v === null ? null : v)),
    new Date().toISOString(),
    jobId,
  ]);
}

export async function getRecentJobTitles(userId: string, limit = 6): Promise<string[]> {
  const rows = await dbAll<{ title: string }>(
    "SELECT title FROM jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, limit],
  );
  return rows.map((row) => row.title);
}

export async function getTodayJobsForUser(userId: string, now: Date = new Date()): Promise<Job[]> {
  // Bornes de la journée locale (UTC+1) calculées sans dépendre du fuseau du serveur.
  const offsetMs = 60 * 60 * 1000;
  const shifted = new Date(now.getTime() + offsetMs);
  const start = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offsetMs);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const rows = await dbAll<JobRow>(
    `SELECT ${JOB_COLUMNS} FROM jobs
     WHERE user_id = ?
       AND (
         (created_at >= ? AND created_at < ?)
         OR (published_at IS NOT NULL AND published_at >= ? AND published_at < ?)
       )
     ORDER BY created_at DESC LIMIT 20`,
    [userId, start.toISOString(), end.toISOString(), start.toISOString(), end.toISOString()],
  );
  return rows.map(mapJobRow);
}
