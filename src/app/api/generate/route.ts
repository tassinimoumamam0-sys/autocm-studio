import { generateForUser } from "@/lib/automation";
import { getCurrentUser } from "@/lib/auth";
import { assertSameOrigin, jsonResponse, routeError, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const result = await generateForUser(user.id);
    return jsonResponse(
      {
        ok: true,
        job: result.job,
        dispatched: result.dispatched,
        message: result.dispatched
          ? "Tâche créée et envoyée au moteur de rendu GitHub Actions."
          : "Script généré. Validez-le dans la file d'attente pour lancer le rendu et la publication.",
      },
      201,
    );
  } catch (error) {
    return routeError(error);
  }
}
