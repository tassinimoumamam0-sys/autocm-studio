import { randomUUID } from "node:crypto";
import { dbRun } from "./db";
import { countQuotaUsed, getAgentByUserId, getQuotaInfo, listActiveAgents } from "./agents";
import { getRecentJobTitles, getJobById, getJobForUser, updateJobFields } from "./jobs";
import { generateVideoContent } from "./gemini";
import { triggerYouTubeWorkflow } from "./github";
import { getPublicYouTubeAccount, getValidYouTubeAccessToken } from "./youtube";
import { logActivity } from "./activity";
import { AppError, isAppError, sanitizeErrorMessage } from "./errors";
import type { Agent, Job, JobStatus } from "./types";

const EXPECTED_CRON_SKIP_CODES = new Set([
  "AGENT_PAUSED",
  "AGENT_NOT_FOUND",
  "YOUTUBE_NOT_CONNECTED",
  "YOUTUBE_RECONNECT_REQUIRED",
  "QUOTA_REACHED",
]);

export interface GenerationResult {
  job: Job;
  dispatched: boolean;
}

async function assertGenerationReady(userId: string): Promise<{ agent: Agent; quotaUsed: number; quotaLimit: number }> {
  const agent = await getAgentByUserId(userId);
  if (!agent) {
    throw new AppError("Aucun agent n'est configuré pour ce compte.", {
      status: 404,
      code: "AGENT_NOT_FOUND",
    });
  }
  if (!agent.is_active) {
    throw new AppError("L'agent est en pause. Activez-le avant de lancer une génération.", {
      status: 409,
      code: "AGENT_PAUSED",
    });
  }
  const youtube = await getPublicYouTubeAccount(userId);
  if (!youtube) {
    throw new AppError("Aucune chaîne YouTube connectée. Connectez votre chaîne depuis « Mes comptes ».", {
      status: 409,
      code: "YOUTUBE_NOT_CONNECTED",
    });
  }
  if (Number(youtube.needs_reconnect)) {
    throw new AppError(
      youtube.last_error ||
        "La connexion YouTube a expiré. Reconnectez votre chaîne depuis « Mes comptes » avant de générer.",
      { status: 409, code: "YOUTUBE_RECONNECT_REQUIRED" },
    );
  }
  const quota = await getQuotaInfo(agent);
  if (quota.remaining <= 0) {
    throw new AppError(
      `Quota du jour atteint (${quota.used}/${quota.limit} vidéos). Il se réinitialise à minuit, heure du Bénin (UTC+1).`,
      { status: 429, code: "QUOTA_REACHED" },
    );
  }
  return { agent, quotaUsed: quota.used, quotaLimit: quota.limit };
}

/**
 * Flux principal : vérifications → Gemini → tâche Turso → workflow GitHub Actions.
 * En mode « validation », la tâche attend l'approbation avant tout déclenchement.
 */
export async function generateForUser(userId: string): Promise<GenerationResult> {
  const { agent } = await assertGenerationReady(userId);
  const recentTitles = await getRecentJobTitles(userId, 6);
  const content = await generateVideoContent({
    niche: agent.niche,
    language: agent.language,
    format: agent.video_format,
    recentTitles,
  });

  const now = new Date().toISOString();
  const jobId = randomUUID();
  const initialStatus: JobStatus = agent.mode === "auto" ? "queued" : "awaiting_approval";

  await dbRun(
    `INSERT INTO jobs
      (id, user_id, title, description, tags, voiceover_script, pixabay_search_queries, status, mode,
       video_format, language, voice, scheduled_for, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    [
      jobId,
      userId,
      content.title,
      content.description,
      JSON.stringify(content.tags),
      content.voiceoverScript,
      JSON.stringify(content.pixabaySearchQueries),
      initialStatus,
      agent.mode,
      agent.video_format,
      agent.language,
      agent.voice,
      now,
      now,
    ],
  );

  // Garde-fou anti-dépassement en cas de requêtes concurrentes.
  const usedAfterInsert = await countQuotaUsed(userId);
  if (usedAfterInsert > agent.videos_per_day) {
    await dbRun("DELETE FROM jobs WHERE id = ?", [jobId]);
    throw new AppError(
      `Quota du jour atteint (${agent.videos_per_day} vidéos maximum). Réessayez demain ou augmentez la fréquence dans les réglages.`,
      { status: 429, code: "QUOTA_REACHED" },
    );
  }

  await logActivity({
    userId,
    jobId,
    type: "job_created",
    level: "info",
    message:
      agent.mode === "auto"
        ? `Script généré : « ${content.title} ». Envoi au moteur de rendu.`
        : `Script prêt à valider : « ${content.title} ».`,
  });

  if (agent.mode === "auto") {
    await dispatchJob(userId, jobId);
    const job = await getJobById(jobId);
    if (!job) throw new AppError("Tâche introuvable après création.", { status: 500 });
    return { job, dispatched: true };
  }

  const job = await getJobById(jobId);
  if (!job) throw new AppError("Tâche introuvable après création.", { status: 500 });
  return { job, dispatched: false };
}

async function requireOwnedJob(userId: string, jobId: string): Promise<Job> {
  const job = await getJobForUser(userId, jobId);
  if (!job) throw new AppError("Tâche introuvable.", { status: 404, code: "JOB_NOT_FOUND" });
  return job;
}

/** Déclenche le workflow GitHub pour une tâche déjà au statut queued. */
export async function dispatchJob(userId: string, jobId: string): Promise<Job> {
  const job = await requireOwnedJob(userId, jobId);
  if (job.status !== "queued") {
    throw new AppError("Cette tâche n'est pas en file d'attente et ne peut pas être envoyée au rendu.", {
      status: 409,
      code: "JOB_NOT_QUEUED",
    });
  }
  try {
    await triggerYouTubeWorkflow(job.id);
    await logActivity({
      userId,
      jobId: job.id,
      type: "job_dispatched",
      level: "info",
      message: `Rendu cloud déclenché sur GitHub Actions : « ${job.title} ».`,
    });
    return job;
  } catch (error) {
    const message = sanitizeErrorMessage(error, 2000);
    await updateJobFields(jobId, {
      status: "failed",
      error_message: message,
      completed_at: new Date().toISOString(),
    });
    await logActivity({
      userId,
      jobId,
      type: "job_failed",
      level: "error",
      message: `Déclenchement impossible pour « ${job.title} » : ${message}`,
    });
    throw error;
  }
}

export async function approveJob(userId: string, jobId: string): Promise<Job> {
  const job = await requireOwnedJob(userId, jobId);
  if (job.status !== "awaiting_approval") {
    throw new AppError("Seule une tâche en attente de validation peut être approuvée.", {
      status: 409,
      code: "JOB_NOT_AWAITING_APPROVAL",
    });
  }
  await updateJobFields(jobId, {
    status: "queued",
    error_message: null,
    completed_at: null,
  });
  await logActivity({
    userId,
    jobId,
    type: "job_approved",
    level: "info",
    message: `Tâche validée : « ${job.title} ».`,
  });
  await dispatchJob(userId, jobId);
  const updated = await getJobById(jobId);
  if (!updated) throw new AppError("Tâche introuvable après validation.", { status: 500 });
  return updated;
}

export async function rejectJob(userId: string, jobId: string): Promise<Job> {
  const job = await requireOwnedJob(userId, jobId);
  if (job.status !== "awaiting_approval") {
    throw new AppError("Seule une tâche en attente de validation peut être refusée.", {
      status: 409,
      code: "JOB_NOT_AWAITING_APPROVAL",
    });
  }
  await updateJobFields(jobId, {
    status: "rejected",
    completed_at: new Date().toISOString(),
    error_message: null,
  });
  await logActivity({
    userId,
    jobId,
    type: "job_rejected",
    level: "warning",
    message: `Script refusé : « ${job.title} ». Le quota correspondant est libéré.`,
  });
  const updated = await getJobById(jobId);
  if (!updated) throw new AppError("Tâche introuvable après refus.", { status: 500 });
  return updated;
}

export async function retryJob(userId: string, jobId: string): Promise<Job> {
  const job = await requireOwnedJob(userId, jobId);
  if (job.status !== "failed") {
    throw new AppError("Seule une tâche en échec peut être relancée.", {
      status: 409,
      code: "JOB_NOT_FAILED",
    });
  }
  await updateJobFields(jobId, {
    status: "queued",
    error_message: null,
    completed_at: null,
    started_at: null,
    workflow_url: null,
  });
  await logActivity({
    userId,
    jobId,
    type: "job_retried",
    level: "info",
    message: `Nouvelle tentative de rendu pour « ${job.title} ».`,
  });
  await dispatchJob(userId, jobId);
  const updated = await getJobById(jobId);
  if (!updated) throw new AppError("Tâche introuvable après relance.", { status: 500 });
  return updated;
}

export async function markJobGenerating(jobId: string, workflowRunUrl?: string): Promise<Job> {
  const job = await getJobById(jobId);
  if (!job) throw new AppError("Tâche introuvable.", { status: 404, code: "JOB_NOT_FOUND" });
  if (job.status === "published" || job.status === "generating") {
    if (workflowRunUrl && workflowRunUrl !== job.workflow_url) {
      await updateJobFields(jobId, { workflow_url: workflowRunUrl });
    }
    return (await getJobById(jobId)) ?? job;
  }
  if (job.status !== "queued" && job.status !== "failed") {
    throw new AppError("Cette tâche n'est pas libérée pour le rendu.", {
      status: 409,
      code: "JOB_NOT_RELEASED",
    });
  }
  const now = new Date().toISOString();
  await updateJobFields(jobId, {
    status: "generating",
    started_at: now,
    error_message: null,
    completed_at: null,
    ...(workflowRunUrl ? { workflow_url: workflowRunUrl } : {}),
  });
  await logActivity({
    userId: job.user_id,
    jobId,
    type: "job_generating",
    level: "info",
    message: `Rendu vidéo démarré : « ${job.title} ».`,
  });
  const updated = await getJobById(jobId);
  if (!updated) throw new AppError("Tâche introuvable après démarrage.", { status: 500 });
  return updated;
}

export async function markJobPublished(
  jobId: string,
  youtubeVideoId: string,
  workflowRunUrl?: string,
): Promise<Job> {
  if (!/^[A-Za-z0-9_-]{5,64}$/.test(youtubeVideoId)) {
    throw new AppError("Identifiant de vidéo YouTube invalide.", { status: 400, code: "INVALID_YOUTUBE_ID" });
  }
  const job = await getJobById(jobId);
  if (!job) throw new AppError("Tâche introuvable.", { status: 404, code: "JOB_NOT_FOUND" });
  if (job.status === "published") {
    if (job.youtube_video_id === youtubeVideoId) return job;
    throw new AppError("Cette tâche a déjà été publiée avec un autre identifiant YouTube.", {
      status: 409,
      code: "JOB_ALREADY_PUBLISHED",
    });
  }
  if (!["queued", "generating", "failed"].includes(job.status)) {
    throw new AppError("Cette tâche ne peut pas être marquée comme publiée.", {
      status: 409,
      code: "INVALID_JOB_STATE",
    });
  }
  const now = new Date().toISOString();
  const youtubeUrl = `https://www.youtube.com/watch?v=${youtubeVideoId}`;
  await updateJobFields(jobId, {
    status: "published",
    youtube_video_id: youtubeVideoId,
    youtube_url: youtubeUrl,
    error_message: null,
    published_at: now,
    completed_at: now,
    ...(workflowRunUrl ? { workflow_url: workflowRunUrl } : {}),
  });
  await logActivity({
    userId: job.user_id,
    jobId,
    type: "job_published",
    level: "success",
    message: `Vidéo publiée sur YouTube : « ${job.title} ».`,
  });
  const updated = await getJobById(jobId);
  if (!updated) throw new AppError("Tâche introuvable après publication.", { status: 500 });
  return updated;
}

export async function markJobFailed(
  jobId: string,
  errorMessage: string,
  workflowRunUrl?: string,
): Promise<Job> {
  const job = await getJobById(jobId);
  if (!job) throw new AppError("Tâche introuvable.", { status: 404, code: "JOB_NOT_FOUND" });
  if (job.status === "published") return job; // ne jamais rétrograder une publication réussie
  if (!["queued", "generating", "failed"].includes(job.status)) {
    throw new AppError("Cette tâche ne peut pas être marquée en échec.", {
      status: 409,
      code: "INVALID_JOB_STATE",
    });
  }
  const message = sanitizeErrorMessage(errorMessage, 2000);
  await updateJobFields(jobId, {
    status: "failed",
    error_message: message,
    completed_at: new Date().toISOString(),
    ...(workflowRunUrl ? { workflow_url: workflowRunUrl } : {}),
  });
  await logActivity({
    userId: job.user_id,
    jobId,
    type: "job_failed",
    level: "error",
    message: `Échec du rendu de « ${job.title} » : ${message}`,
  });
  const updated = await getJobById(jobId);
  if (!updated) throw new AppError("Tâche introuvable après échec.", { status: 500 });
  return updated;
}

/** Payload public (sans secrets) récupéré par le workflow GitHub Actions. */
export async function getAutomationJobPayload(jobId: string): Promise<Record<string, unknown>> {
  const job = await getJobById(jobId);
  if (!job) throw new AppError("Tâche introuvable.", { status: 404, code: "JOB_NOT_FOUND" });
  if (job.status === "awaiting_approval" || job.status === "rejected") {
    throw new AppError("Cette tâche n'est pas libérée pour le rendu (validation requise).", {
      status: 409,
      code: "JOB_NOT_RELEASED",
    });
  }
  if (job.status === "published") {
    throw new AppError("Cette tâche a déjà été publiée.", { status: 409, code: "JOB_ALREADY_PUBLISHED" });
  }
  if (job.status === "failed") {
    throw new AppError("Cette tâche est en échec. Relancez-la depuis AutoCM.", {
      status: 409,
      code: "JOB_FAILED",
    });
  }
  return {
    jobId: job.id,
    title: job.title,
    description: job.description,
    tags: job.tags,
    voiceoverScript: job.voiceover_script,
    pixabaySearchQueries: job.pixabay_search_queries,
    language: job.language,
    voice: job.voice,
    videoFormat: job.video_format,
    status: job.status,
  };
}

export async function getAutomationTokenPayload(jobId: string): Promise<{
  accessToken: string;
  expiresAt: string;
  channelId: string;
  channelTitle: string;
}> {
  const job = await getJobById(jobId);
  if (!job) throw new AppError("Tâche introuvable.", { status: 404, code: "JOB_NOT_FOUND" });
  if (job.status !== "queued" && job.status !== "generating") {
    throw new AppError("Le token n'est pas disponible pour cette tâche.", {
      status: 409,
      code: "JOB_NOT_RELEASED",
    });
  }
  const token = await getValidYouTubeAccessToken(job.user_id);
  return {
    accessToken: token.accessToken,
    expiresAt: token.expiresAt,
    channelId: token.channelId,
    channelTitle: token.channelTitle,
  };
}

export interface CronResult {
  userId: string;
  status: "generated" | "awaiting_approval" | "skipped" | "failed";
  jobId?: string;
  title?: string;
  code?: string;
  message?: string;
}

export interface CronSummary {
  ok: boolean;
  totalTargets: number;
  generated: number;
  awaitingApproval: number;
  skipped: number;
  failed: number;
  results: CronResult[];
}

/**
 * Traite le cron pour un utilisateur ciblé ou pour tous les agents actifs.
 * Chaque appel crée au maximum une vidéo par compte éligible, dans la limite du quota.
 */
export async function runCron(options: { userId?: string } = {}): Promise<CronSummary> {
  const targets: Agent[] = [];
  if (options.userId) {
    const agent = await getAgentByUserId(options.userId);
    if (agent) targets.push(agent);
  } else {
    targets.push(...(await listActiveAgents()));
  }

  const results: CronResult[] = [];
  for (const agent of targets) {
    try {
      const result = await generateForUser(agent.user_id);
      results.push({
        userId: agent.user_id,
        status: result.dispatched ? "generated" : "awaiting_approval",
        jobId: result.job.id,
        title: result.job.title,
      });
    } catch (error) {
      const code = isAppError(error) ? error.code : "INTERNAL_ERROR";
      const message = sanitizeErrorMessage(error);
      if (EXPECTED_CRON_SKIP_CODES.has(code)) {
        results.push({ userId: agent.user_id, status: "skipped", code, message });
      } else {
        results.push({ userId: agent.user_id, status: "failed", code, message });
      }
    }
  }

  const generated = results.filter((r) => r.status === "generated").length;
  const awaitingApproval = results.filter((r) => r.status === "awaiting_approval").length;
  const skipped = results.filter((r) => r.status === "skipped").length;
  const failed = results.filter((r) => r.status === "failed").length;
  return {
    ok: failed === 0,
    totalTargets: targets.length,
    generated,
    awaitingApproval,
    skipped,
    failed,
    results,
  };
}
