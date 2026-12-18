import { markJobFailed, markJobGenerating, markJobPublished } from "@/lib/automation";
import { ValidationError } from "@/lib/errors";
import { assertCronAuth, jsonResponse, parseJsonBody, routeError } from "@/lib/http";
import { callbackSchema, parseOrThrow } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    assertCronAuth(request);
    const body = await parseJsonBody(request);
    const input = parseOrThrow(callbackSchema, body);

    if (input.status === "generating") {
      const job = await markJobGenerating(input.jobId, input.workflowRunUrl);
      return jsonResponse({ ok: true, jobId: job.id, status: job.status });
    }

    if (input.status === "published") {
      if (!input.youtubeVideoId) {
        throw new ValidationError("youtubeVideoId est requis pour marquer une vidéo publiée.");
      }
      const job = await markJobPublished(input.jobId, input.youtubeVideoId, input.workflowRunUrl);
      return jsonResponse({
        ok: true,
        jobId: job.id,
        status: job.status,
        youtubeUrl: job.youtube_url,
      });
    }

    const message = input.errorMessage?.trim() || "Le workflow GitHub Actions a échoué sans message d'erreur.";
    const job = await markJobFailed(input.jobId, message, input.workflowRunUrl);
    return jsonResponse({ ok: true, jobId: job.id, status: job.status });
  } catch (error) {
    return routeError(error);
  }
}
