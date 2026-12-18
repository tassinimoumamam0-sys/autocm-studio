import { randomUUID } from "node:crypto";
import { dbAll, dbRun } from "./db";
import type { Activity, ActivityLevel } from "./types";

export async function logActivity(params: {
  userId: string;
  type: string;
  message: string;
  level?: ActivityLevel;
  jobId?: string | null;
}): Promise<void> {
  try {
    await dbRun(
      "INSERT INTO activity_logs (id, user_id, job_id, type, message, level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [
        randomUUID(),
        params.userId,
        params.jobId ?? null,
        params.type,
        params.message,
        params.level ?? "info",
        new Date().toISOString(),
      ],
    );
  } catch (error) {
    // La journalisation ne doit jamais casser le flux principal.
    console.error("[AutoCM] Impossible d'enregistrer l'activité :", error instanceof Error ? error.message : error);
  }
}

export async function listActivities(userId: string, limit = 10): Promise<Activity[]> {
  return dbAll<Activity>(
    `SELECT id, user_id, job_id, type, message, level, created_at
     FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    [userId, limit],
  );
}

export async function pruneActivities(userId: string, keep = 200): Promise<void> {
  try {
    await dbRun(
      `DELETE FROM activity_logs WHERE user_id = ? AND id NOT IN (
        SELECT id FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?
      )`,
      [userId, userId, keep],
    );
  } catch {
    // nettoyage facultatif
  }
}
