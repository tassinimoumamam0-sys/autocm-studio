import { DEFAULT_NICHE, DEFAULT_PREFERRED_TIMES, DEFAULT_VOICES } from "./constants";

export interface Migration {
  id: string;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    id: "001_initial_schema",
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        is_active INTEGER NOT NULL DEFAULT 1,
        niche TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'en')),
        voice TEXT NOT NULL,
        videos_per_day INTEGER NOT NULL DEFAULT 2,
        preferred_times TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'approval' CHECK (mode IN ('approval', 'auto')),
        video_format TEXT NOT NULL DEFAULT 'vertical' CHECK (video_format IN ('vertical', 'horizontal')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS youtube_accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        google_sub TEXT,
        channel_id TEXT NOT NULL,
        channel_title TEXT NOT NULL,
        channel_thumbnail TEXT,
        access_token_enc TEXT NOT NULL,
        refresh_token_enc TEXT NOT NULL,
        token_expires_at TEXT NOT NULL,
        scope TEXT,
        needs_reconnect INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        connected_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        tags TEXT NOT NULL,
        voiceover_script TEXT NOT NULL,
        pixabay_search_queries TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('awaiting_approval', 'queued', 'generating', 'published', 'failed', 'rejected')),
        mode TEXT NOT NULL CHECK (mode IN ('approval', 'auto')),
        video_format TEXT NOT NULL CHECK (video_format IN ('vertical', 'horizontal')),
        language TEXT NOT NULL CHECK (language IN ('fr', 'en')),
        voice TEXT NOT NULL,
        scheduled_for TEXT,
        youtube_video_id TEXT,
        youtube_url TEXT,
        error_message TEXT,
        workflow_run_id TEXT,
        workflow_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        started_at TEXT,
        published_at TEXT,
        completed_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_jobs_user_created ON jobs(user_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_jobs_user_status ON jobs(user_id, status)`,
      `CREATE INDEX IF NOT EXISTS idx_jobs_user_published ON jobs(user_id, published_at)`,
      `CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        job_id TEXT,
        type TEXT NOT NULL,
        message TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'info',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_activity_user_created ON activity_logs(user_id, created_at DESC)`,
    ],
  },
];

export const DEFAULT_AGENT_VALUES = {
  niche: DEFAULT_NICHE,
  language: "fr" as const,
  voice: DEFAULT_VOICES.fr,
  videosPerDay: 2,
  preferredTimes: DEFAULT_PREFERRED_TIMES,
  mode: "approval" as const,
  videoFormat: "vertical" as const,
};
