import { clearSessionCookie } from "@/lib/auth";
import { assertSameOrigin, jsonResponse, routeError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    await clearSessionCookie();
    return jsonResponse({ ok: true });
  } catch (error) {
    return routeError(error);
  }
}
