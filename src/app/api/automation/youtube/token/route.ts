import { getAutomationTokenPayload } from "@/lib/automation";
import { AppError } from "@/lib/errors";
import { assertCronAuth, jsonResponse, routeError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fournit un access_token YouTube frais au workflow (jamais de refresh_token exposé).
 * Protégé par CRON_SECRET et limité au propriétaire de la tâche.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    assertCronAuth(request);
    const jobId = new URL(request.url).searchParams.get("jobId")?.trim();
    if (!jobId) {
      throw new AppError("Le paramètre jobId est requis.", { status: 400, code: "MISSING_JOB_ID" });
    }
    const payload = await getAutomationTokenPayload(jobId);
    return jsonResponse({ ok: true, ...payload });
  } catch (error) {
    return routeError(error);
  }
}
