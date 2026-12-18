import { getCurrentUser } from "@/lib/auth";
import { jsonResponse, routeError, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    return jsonResponse({ ok: true, user });
  } catch (error) {
    return routeError(error);
  }
}
