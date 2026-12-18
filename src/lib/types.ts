export type AgentMode = "approval" | "auto";
export type VideoFormat = "vertical" | "horizontal";
export type LanguageCode = "fr" | "en";
export type JobStatus =
  | "awaiting_approval"
  | "queued"
  | "generating"
  | "published"
  | "failed"
  | "rejected";

export type ActivityLevel = "info" | "success" | "warning" | "error";

export interface User {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface Agent {
  id: string;
  user_id: string;
  is_active: number;
  niche: string;
  language: LanguageCode;
  voice: string;
  videos_per_day: number;
  preferred_times: string[];
  mode: AgentMode;
  video_format: VideoFormat;
  created_at: string;
  updated_at: string;
}

export interface Job {
  id: string;
  user_id: string;
  title: string;
  description: string;
  tags: string[];
  voiceover_script: string;
  pixabay_search_queries: string[];
  status: JobStatus;
  mode: AgentMode;
  video_format: VideoFormat;
  language: LanguageCode;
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

export interface YouTubeAccountPublic {
  id: string;
  channel_id: string;
  channel_title: string;
  channel_thumbnail: string | null;
  token_expires_at: string;
  scope: string | null;
  needs_reconnect: number;
  last_error: string | null;
  connected_at: string;
  updated_at: string;
}

export interface Activity {
  id: string;
  user_id: string;
  job_id: string | null;
  type: string;
  message: string;
  level: ActivityLevel;
  created_at: string;
}

export interface EnvCheckItem {
  key: string;
  label: string;
  group: "base" | "ia" | "automation" | "youtube";
  configured: boolean;
  valid: boolean;
  optional?: boolean;
  hint: string;
}

export interface PlannedSlot {
  iso: string;
  time: string;
  dayLabel: string;
  dateLabel: string;
}

export interface QuotaInfo {
  used: number;
  limit: number;
  remaining: number;
  timezone: string;
}
