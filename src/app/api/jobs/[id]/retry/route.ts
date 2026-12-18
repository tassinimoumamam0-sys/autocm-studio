import { retryJob } from "@/lib/automation";
import { getCurrentUser } from "@/lib/auth";
import { assertSameOrigin, jsonResponse, routeError, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await context.params;
    const job = await retryJob(user.id, id);
    return jsonResponse({ ok: true, job, message: "Tâche relancée sur le moteur de rendu." });
  } catch (error) {
    return routeError(error);
  }
}
