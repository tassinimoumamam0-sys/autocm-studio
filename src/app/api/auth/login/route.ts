import { authenticateUser, setSessionCookie, touchLastLogin } from "@/lib/auth";
import { parseOrThrow, loginSchema } from "@/lib/validation";
import { assertSameOrigin, jsonResponse, parseJsonBody, routeError } from "@/lib/http";
import { AppError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const body = await parseJsonBody(request);
    const input = parseOrThrow(loginSchema, body);
    const user = await authenticateUser(input.email, input.password);
    if (!user) {
      throw new AppError("Adresse e-mail ou mot de passe incorrect.", {
        status: 401,
        code: "INVALID_CREDENTIALS",
      });
    }
    await setSessionCookie(user);
    await touchLastLogin(user.id);
    return jsonResponse({ ok: true, user });
  } catch (error) {
    return routeError(error);
  }
}
