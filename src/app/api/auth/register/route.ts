import { registerUser, setSessionCookie } from "@/lib/auth";
import { parseOrThrow, registerSchema } from "@/lib/validation";
import { assertSameOrigin, jsonResponse, parseJsonBody, routeError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const body = await parseJsonBody(request);
    const input = parseOrThrow(registerSchema, body);
    const user = await registerUser(input);
    await setSessionCookie(user);
    return jsonResponse({ ok: true, user }, 201);
  } catch (error) {
    return routeError(error);
  }
}
