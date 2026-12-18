import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { signValue } from "@/lib/crypto";
import { sanitizeErrorMessage } from "@/lib/errors";
import { assertSameOrigin, jsonResponse, routeError, unauthorized } from "@/lib/http";
import { buildGoogleAuthUrl, disconnectYouTubeAccount } from "@/lib/youtube";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "autocm_oauth_state";
const OAUTH_STATE_TTL_SECONDS = 10 * 60;

function appBaseUrl(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // retombe sur l'origine de la requête
    }
  }
  return new URL(request.url).origin;
}

function accountsRedirect(request: Request, params: Record<string, string>): NextResponse {
  const url = new URL("/accounts", appBaseUrl(request));
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url);
}

/** Démarre le flux OAuth 2.0 Google / YouTube. */
export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    const loginUrl = new URL("/login", appBaseUrl(request));
    loginUrl.searchParams.set("next", "/accounts");
    return NextResponse.redirect(loginUrl);
  }
  try {
    const nonce = crypto.randomUUID();
    const state = signValue(
      JSON.stringify({
        sub: user.id,
        nonce,
        exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SECONDS,
      }),
    );
    const cookieStore = await cookies();
    cookieStore.set(OAUTH_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: OAUTH_STATE_TTL_SECONDS,
    });
    return NextResponse.redirect(buildGoogleAuthUrl(state));
  } catch (error) {
    return accountsRedirect(request, {
      youtube: "error",
      message: sanitizeErrorMessage(error, 300),
    });
  }
}

/** Déconnecte la chaîne YouTube (suppression des tokens chiffrés + révocation best effort). */
export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const existed = await disconnectYouTubeAccount(user.id);
    return jsonResponse({ ok: true, disconnected: existed });
  } catch (error) {
    return routeError(error);
  }
}
