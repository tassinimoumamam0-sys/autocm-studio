import { NextResponse } from "next/server";
import { AppError, isAppError, sanitizeErrorMessage } from "./errors";
import { getCronSecret } from "./env";
import { secureCompare } from "./crypto";

export function jsonResponse(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function routeError(error: unknown): NextResponse {
  const status = isAppError(error) ? error.status : 500;
  const code = isAppError(error) ? error.code : "INTERNAL_ERROR";
  const message = sanitizeErrorMessage(error);
  if (status >= 500) {
    console.error(`[AutoCM API] ${code}: ${message}`);
  }
  return jsonResponse({ error: message, code }, status);
}

export function unauthorized(message = "Authentification requise."): NextResponse {
  return jsonResponse({ error: message, code: "UNAUTHORIZED" }, 401);
}

export function getBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? request.headers.get("Authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/** Vérifie l'en-tête Authorization: Bearer <CRON_SECRET> à temps constant. */
export function assertCronAuth(request: Request): void {
  const expected = getCronSecret();
  const provided = getBearerToken(request);
  if (!provided || !secureCompare(provided, expected)) {
    throw new AppError("En-tête Authorization invalide ou CRON_SECRET incorrect.", {
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
}

export async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    throw new AppError("Corps de requête JSON invalide.", { status: 400, code: "INVALID_JSON" });
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new AppError("Le corps de la requête doit être un objet JSON.", {
      status: 400,
      code: "INVALID_BODY",
    });
  }
  return data as Record<string, unknown>;
}

/**
 * Protection CSRF complémentaire : si un en-tête Origin est présent (navigateur),
 * il doit correspondre à l'origine de l'application.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new AppError("Origine de la requête invalide.", { status: 403, code: "FORBIDDEN_ORIGIN" });
  }
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // ignore
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {
      // ignore
    }
  }
  if (!allowed.has(originUrl.origin)) {
    throw new AppError("Origine non autorisée.", { status: 403, code: "FORBIDDEN_ORIGIN" });
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") ?? "unknown";
}
