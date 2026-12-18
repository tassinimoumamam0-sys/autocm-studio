import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { secureCompare, verifySignedValue } from "@/lib/crypto";
import { sanitizeErrorMessage } from "@/lib/errors";
import { exchangeCodeForTokens, saveYouTubeAccountFromOAuth } from "@/lib/youtube";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "autocm_oauth_state";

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
  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

interface OAuthStatePayload {
  sub: string;
  nonce: string;
  exp: number;
}

export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const googleError = url.searchParams.get("error");
    if (googleError) {
      const description = url.searchParams.get("error_description") || googleError;
      return accountsRedirect(request, {
        youtube: "error",
        message: sanitizeErrorMessage(`Google a refusé l'autorisation : ${description}`, 300),
      });
    }

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) {
      return accountsRedirect(request, {
        youtube: "error",
        message: "Réponse OAuth incomplète : code ou state manquant.",
      });
    }

    const rawState = verifySignedValue(state);
    if (!rawState) {
      return accountsRedirect(request, {
        youtube: "error",
        message: "État OAuth invalide ou signature incorrecte. Relancez la connexion.",
      });
    }
    let payload: OAuthStatePayload;
    try {
      payload = JSON.parse(rawState) as OAuthStatePayload;
    } catch {
      return accountsRedirect(request, { youtube: "error", message: "État OAuth illisible." });
    }
    if (!payload.sub || !payload.nonce || typeof payload.exp !== "number" || payload.exp <= Math.floor(Date.now() / 1000)) {
      return accountsRedirect(request, {
        youtube: "error",
        message: "La demande de connexion a expiré. Relancez la connexion depuis « Mes comptes ».",
      });
    }

    const cookieStore = await cookies();
    const cookieNonce = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
    if (!cookieNonce || !secureCompare(cookieNonce, payload.nonce)) {
      return accountsRedirect(request, {
        youtube: "error",
        message: "Cookie de sécurité OAuth absent ou invalide. Relancez la connexion.",
      });
    }

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.redirect(new URL("/login", appBaseUrl(request)));
    }
    if (user.id !== payload.sub) {
      return accountsRedirect(request, {
        youtube: "error",
        message: "L'état OAuth ne correspond pas à l'utilisateur connecté. Relancez la connexion.",
      });
    }

    const tokens = await exchangeCodeForTokens(code);
    const account = await saveYouTubeAccountFromOAuth(user.id, tokens);
    return accountsRedirect(request, {
      youtube: "connected",
      channel: account.channel_title,
    });
  } catch (error) {
    return accountsRedirect(request, {
      youtube: "error",
      message: sanitizeErrorMessage(error, 300),
    });
  }
}
