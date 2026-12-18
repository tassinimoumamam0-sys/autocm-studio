import { randomUUID } from "node:crypto";
import { dbGet, dbRun } from "./db";
import { getGoogleOAuthConfig } from "./env";
import { AppError, sanitizeErrorMessage } from "./errors";
import { decryptToken, encryptToken } from "./crypto";
import { logActivity } from "./activity";
import type { YouTubeAccountPublic } from "./types";

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const YOUTUBE_CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels";

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export interface YouTubeAccountRow {
  id: string;
  user_id: string;
  google_sub: string | null;
  channel_id: string;
  channel_title: string;
  channel_thumbnail: string | null;
  access_token_enc: string;
  refresh_token_enc: string;
  token_expires_at: string;
  scope: string | null;
  needs_reconnect: number;
  last_error: string | null;
  connected_at: string;
  updated_at: string;
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  id_token?: string;
}

export interface ChannelInfo {
  channelId: string;
  channelTitle: string;
  thumbnail: string | null;
}

export interface ValidAccessToken {
  accessToken: string;
  expiresAt: string;
  channelId: string;
  channelTitle: string;
  refreshed: boolean;
}

export async function getYouTubeAccountRow(userId: string): Promise<YouTubeAccountRow | null> {
  return dbGet<YouTubeAccountRow>("SELECT * FROM youtube_accounts WHERE user_id = ?", [userId]);
}

export function toPublicYouTubeAccount(row: YouTubeAccountRow): YouTubeAccountPublic {
  return {
    id: row.id,
    channel_id: row.channel_id,
    channel_title: row.channel_title,
    channel_thumbnail: row.channel_thumbnail,
    token_expires_at: row.token_expires_at,
    scope: row.scope,
    needs_reconnect: Number(row.needs_reconnect) ? 1 : 0,
    last_error: row.last_error,
    connected_at: row.connected_at,
    updated_at: row.updated_at,
  };
}

export async function getPublicYouTubeAccount(userId: string): Promise<YouTubeAccountPublic | null> {
  const row = await getYouTubeAccountRow(userId);
  return row ? toPublicYouTubeAccount(row) : null;
}

export function buildGoogleAuthUrl(state: string): string {
  const { clientId, redirectUri } = getGoogleOAuthConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function readGoogleError(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  try {
    const parsed = JSON.parse(text) as { error?: string; error_description?: string; message?: string };
    const code = parsed.error ? `${parsed.error}` : "";
    const description = parsed.error_description || parsed.message || "";
    const combined = [code, description].filter(Boolean).join(" — ");
    return combined || `HTTP ${response.status}`;
  } catch {
    return text.slice(0, 400) || `HTTP ${response.status}`;
  }
}

export async function exchangeCodeForTokens(code: string): Promise<GoogleTokenResponse> {
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (error) {
    throw new AppError(`Impossible de joindre Google OAuth : ${sanitizeErrorMessage(error)}`, {
      status: 502,
      code: "GOOGLE_OAUTH_ERROR",
    });
  }
  if (!response.ok) {
    const detail = await readGoogleError(response);
    throw new AppError(`Échange du code OAuth Google échoué (HTTP ${response.status}) : ${detail}`, {
      status: 502,
      code: "GOOGLE_OAUTH_ERROR",
    });
  }
  const tokens = (await response.json()) as GoogleTokenResponse;
  if (!tokens.access_token) {
    throw new AppError("Google n'a pas renvoyé de access_token.", { status: 502, code: "GOOGLE_OAUTH_ERROR" });
  }
  return tokens;
}

export async function fetchChannelInfo(accessToken: string): Promise<ChannelInfo> {
  let response: Response;
  try {
    response = await fetch(`${YOUTUBE_CHANNELS_URL}?part=snippet&mine=true`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (error) {
    throw new AppError(`Impossible de joindre l'API YouTube : ${sanitizeErrorMessage(error)}`, {
      status: 502,
      code: "YOUTUBE_API_ERROR",
    });
  }
  if (!response.ok) {
    const detail = await readGoogleError(response);
    throw new AppError(`Récupération de la chaîne YouTube échouée (HTTP ${response.status}) : ${detail}`, {
      status: 502,
      code: "YOUTUBE_API_ERROR",
    });
  }
  const payload = (await response.json()) as {
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
      };
    }>;
  };
  const item = payload.items?.[0];
  if (!item?.id) {
    throw new AppError(
      "Aucune chaîne YouTube n'est associée à ce compte Google. Créez une chaîne sur YouTube (studio.youtube.com) puis reconnectez-la.",
      { status: 400, code: "YOUTUBE_NO_CHANNEL" },
    );
  }
  const snippet = item.snippet;
  return {
    channelId: item.id,
    channelTitle: snippet?.title || "Chaîne YouTube",
    thumbnail:
      snippet?.thumbnails?.high?.url ?? snippet?.thumbnails?.medium?.url ?? snippet?.thumbnails?.default?.url ?? null,
  };
}

function decodeIdTokenPayload(idToken: string | undefined): { sub?: string; email?: string } | null {
  if (!idToken) return null;
  const parts = idToken.split(".");
  if (parts.length < 2) return null;
  try {
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(json) as { sub?: string; email?: string };
    return payload;
  } catch {
    return null;
  }
}

export async function saveYouTubeAccountFromOAuth(
  userId: string,
  tokens: GoogleTokenResponse,
): Promise<YouTubeAccountPublic> {
  const existing = await getYouTubeAccountRow(userId);
  const newRefreshToken = tokens.refresh_token?.trim() || null;
  if (!newRefreshToken && !existing?.refresh_token_enc) {
    throw new AppError(
      "Google n'a pas fourni de refresh_token. Révoquez l'accès d'AutoCM dans votre compte Google (myaccount.google.com/permissions) puis reconnectez la chaîne.",
      { status: 400, code: "GOOGLE_NO_REFRESH_TOKEN" },
    );
  }
  const channel = await fetchChannelInfo(tokens.access_token);
  const accessTokenEnc = encryptToken(tokens.access_token);
  const refreshTokenEnc = newRefreshToken ? encryptToken(newRefreshToken) : existing!.refresh_token_enc;
  const now = new Date();
  const expiresInSeconds = Number(tokens.expires_in) > 0 ? Number(tokens.expires_in) : 3600;
  const tokenExpiresAt = new Date(now.getTime() + expiresInSeconds * 1000).toISOString();
  const idPayload = decodeIdTokenPayload(tokens.id_token);
  const scope = tokens.scope ?? YOUTUBE_SCOPES.join(" ");
  const nowIso = now.toISOString();

  await dbRun(
    `INSERT INTO youtube_accounts
      (id, user_id, google_sub, channel_id, channel_title, channel_thumbnail, access_token_enc, refresh_token_enc,
       token_expires_at, scope, needs_reconnect, last_error, connected_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       google_sub = excluded.google_sub,
       channel_id = excluded.channel_id,
       channel_title = excluded.channel_title,
       channel_thumbnail = excluded.channel_thumbnail,
       access_token_enc = excluded.access_token_enc,
       refresh_token_enc = excluded.refresh_token_enc,
       token_expires_at = excluded.token_expires_at,
       scope = excluded.scope,
       needs_reconnect = 0,
       last_error = NULL,
       connected_at = excluded.connected_at,
       updated_at = excluded.updated_at`,
    [
      randomUUID(),
      userId,
      idPayload?.sub ?? null,
      channel.channelId,
      channel.channelTitle,
      channel.thumbnail,
      accessTokenEnc,
      refreshTokenEnc,
      tokenExpiresAt,
      scope,
      nowIso,
      nowIso,
    ],
  );

  const saved = await getPublicYouTubeAccount(userId);
  if (!saved) throw new AppError("Impossible d'enregistrer la chaîne YouTube.", { status: 500 });
  await logActivity({
    userId,
    type: "youtube_connected",
    level: "success",
    message: `Chaîne YouTube connectée : ${channel.channelTitle}.`,
  });
  return saved;
}

async function markReconnectRequired(userId: string, message: string): Promise<void> {
  const row = await getYouTubeAccountRow(userId);
  await dbRun(
    "UPDATE youtube_accounts SET needs_reconnect = 1, last_error = ?, updated_at = ? WHERE user_id = ?",
    [sanitizeErrorMessage(message, 1000), new Date().toISOString(), userId],
  );
  if (row && !Number(row.needs_reconnect)) {
    await logActivity({
      userId,
      type: "youtube_reconnect_required",
      level: "warning",
      message: "La connexion YouTube doit être renouvelée. Reconnectez la chaîne depuis « Mes comptes ».",
    });
  }
}

async function refreshAccessToken(row: YouTubeAccountRow): Promise<ValidAccessToken> {
  const { clientId, clientSecret } = getGoogleOAuthConfig();
  let refreshToken: string;
  try {
    refreshToken = decryptToken(row.refresh_token_enc);
  } catch {
    const message =
      "Impossible de déchiffrer le refresh token YouTube (AUTH_SECRET modifié ?). Reconnectez la chaîne depuis « Mes comptes ».";
    await markReconnectRequired(row.user_id, message);
    throw new AppError(message, { status: 409, code: "YOUTUBE_RECONNECT_REQUIRED" });
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (error) {
    throw new AppError(`Impossible de joindre Google OAuth pour rafraîchir le token : ${sanitizeErrorMessage(error)}`, {
      status: 502,
      code: "YOUTUBE_REFRESH_FAILED",
    });
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let errorCode = "";
    let detail = `HTTP ${response.status}`;
    try {
      const parsed = JSON.parse(text) as { error?: string; error_description?: string };
      errorCode = parsed.error ?? "";
      detail = [parsed.error, parsed.error_description].filter(Boolean).join(" — ") || detail;
    } catch {
      detail = text.slice(0, 300) || detail;
    }
    if (errorCode === "invalid_grant") {
      const message =
        "La connexion YouTube a expiré ou a été révoquée (invalid_grant). Reconnectez votre chaîne depuis « Mes comptes ».";
      await markReconnectRequired(row.user_id, message);
      throw new AppError(message, { status: 409, code: "YOUTUBE_RECONNECT_REQUIRED" });
    }
    if (errorCode === "invalid_client" || errorCode === "unauthorized_client") {
      throw new AppError(
        `Rafraîchissement du token YouTube refusé (${detail}). Vérifiez GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET dans Vercel.`,
        { status: 502, code: "YOUTUBE_REFRESH_FAILED" },
      );
    }
    throw new AppError(`Rafraîchissement du token YouTube échoué : ${detail}`, {
      status: 502,
      code: "YOUTUBE_REFRESH_FAILED",
    });
  }

  const tokens = (await response.json()) as GoogleTokenResponse;
  if (!tokens.access_token) {
    throw new AppError("Google n'a pas renvoyé de access_token lors du rafraîchissement.", {
      status: 502,
      code: "YOUTUBE_REFRESH_FAILED",
    });
  }
  const now = new Date();
  const expiresInSeconds = Number(tokens.expires_in) > 0 ? Number(tokens.expires_in) : 3600;
  const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000).toISOString();
  const accessTokenEnc = encryptToken(tokens.access_token);
  const refreshTokenEnc = tokens.refresh_token ? encryptToken(tokens.refresh_token) : row.refresh_token_enc;
  await dbRun(
    `UPDATE youtube_accounts SET access_token_enc = ?, refresh_token_enc = ?, token_expires_at = ?,
       scope = COALESCE(?, scope), needs_reconnect = 0, last_error = NULL, updated_at = ?
     WHERE user_id = ?`,
    [accessTokenEnc, refreshTokenEnc, expiresAt, tokens.scope ?? null, now.toISOString(), row.user_id],
  );
  return {
    accessToken: tokens.access_token,
    expiresAt,
    channelId: row.channel_id,
    channelTitle: row.channel_title,
    refreshed: true,
  };
}

/**
 * Retourne un access_token YouTube valide, rafraîchi automatiquement si nécessaire.
 * Les tokens sont déchiffrés uniquement en mémoire et ne sont jamais journalisés.
 */
export async function getValidYouTubeAccessToken(userId: string): Promise<ValidAccessToken> {
  const row = await getYouTubeAccountRow(userId);
  if (!row) {
    throw new AppError("Aucune chaîne YouTube connectée pour ce compte.", {
      status: 409,
      code: "YOUTUBE_NOT_CONNECTED",
    });
  }
  if (Number(row.needs_reconnect)) {
    throw new AppError(
      row.last_error ||
        "La connexion YouTube a expiré. Reconnectez votre chaîne depuis « Mes comptes ».",
      { status: 409, code: "YOUTUBE_RECONNECT_REQUIRED" },
    );
  }
  const expiresAtMs = Date.parse(row.token_expires_at);
  const stillValid = Number.isFinite(expiresAtMs) && expiresAtMs - REFRESH_MARGIN_MS > Date.now();
  if (stillValid) {
    try {
      const accessToken = decryptToken(row.access_token_enc);
      return {
        accessToken,
        expiresAt: row.token_expires_at,
        channelId: row.channel_id,
        channelTitle: row.channel_title,
        refreshed: false,
      };
    } catch {
      // Le token d'accès est illisible : on tente le rafraîchissement avec le refresh token.
    }
  }
  return refreshAccessToken(row);
}

/** Déconnecte la chaîne : révoque le token chez Google (best effort) puis supprime la ligne chiffrée. */
export async function disconnectYouTubeAccount(userId: string): Promise<boolean> {
  const row = await getYouTubeAccountRow(userId);
  if (!row) return false;

  let tokenToRevoke: string | null = null;
  try {
    tokenToRevoke = decryptToken(row.refresh_token_enc);
  } catch {
    try {
      tokenToRevoke = decryptToken(row.access_token_enc);
    } catch {
      tokenToRevoke = null;
    }
  }
  if (tokenToRevoke) {
    try {
      await fetch(GOOGLE_REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: tokenToRevoke }).toString(),
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
    } catch {
      // La révocation côté Google est facultative : la suppression locale suffit.
    }
  }
  await dbRun("DELETE FROM youtube_accounts WHERE user_id = ?", [userId]);
  await logActivity({
    userId,
    type: "youtube_disconnected",
    level: "info",
    message: `Chaîne YouTube déconnectée (${row.channel_title}).`,
  });
  return true;
}
