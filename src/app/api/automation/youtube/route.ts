import { getAutomationJobPayload } from "@/lib/automation";
import { AppError } from "@/lib/errors";
import { assertCronAuth, jsonResponse, routeError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    assertCronAuth(request);
    const jobId = new URL(request.url).searchParams.get("jobId")?.trim();
    if (!jobId) {
      throw new AppError("Le paramètre jobId est requis.", { status: 400, code: "MISSING_JOB_ID" });
    }
    const payload = await getAutomationJobPayload(jobId);
    return jsonResponse({ ok: true, job: payload });
  } catch (error) {
    return routeError(error);
  }
}
