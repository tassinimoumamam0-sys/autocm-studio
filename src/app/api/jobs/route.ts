import { getAgentByUserId, getQuotaInfo } from "@/lib/agents";
import { getCurrentUser } from "@/lib/auth";
import { jsonResponse, routeError, unauthorized } from "@/lib/http";
import { listJobsForUser } from "@/lib/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const [jobs, agent] = await Promise.all([listJobsForUser(user.id), getAgentByUserId(user.id)]);
    const quota = agent ? await getQuotaInfo(agent) : null;
    return jsonResponse({ ok: true, jobs, quota });
  } catch (error) {
    return routeError(error);
  }
}
