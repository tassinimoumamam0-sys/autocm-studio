import { rejectJob } from "@/lib/automation";
import { getCurrentUser } from "@/lib/auth";
import { assertSameOrigin, jsonResponse, routeError, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await context.params;
    const job = await rejectJob(user.id, id);
    return jsonResponse({ ok: true, job, message: "Tâche refusée. Le quota du jour est libéré." });
  } catch (error) {
    return routeError(error);
  }
}
