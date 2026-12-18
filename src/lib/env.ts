import { ConfigError } from "./errors";

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function requireEnv(name: string): string {
  const value = optionalEnv(name);
  if (!value) {
    throw new ConfigError(
      `La variable d'environnement ${name} est manquante. Ajoutez-la dans Vercel (Settings → Environment Variables), puis redéployez.`,
    );
  }
  return value;
}

export function getAppUrl(): string {
  const raw = requireEnv("NEXT_PUBLIC_APP_URL");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError("NEXT_PUBLIC_APP_URL n'est pas une URL valide (ex. https://autocm.vercel.app).");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ConfigError("NEXT_PUBLIC_APP_URL doit commencer par https:// (ou http:// en local).");
  }
  return url.origin + url.pathname.replace(/\/+$/, "");
}

export function getAuthSecret(): string {
  const secret = requireEnv("AUTH_SECRET");
  if (secret.length < 32) {
    throw new ConfigError("AUTH_SECRET doit contenir au moins 32 caractères. Générez-le avec : openssl rand -base64 48");
  }
  return secret;
}

export function getCronSecret(): string {
  const secret = requireEnv("CRON_SECRET");
  if (secret.length < 16) {
    throw new ConfigError("CRON_SECRET doit contenir au moins 16 caractères. Générez-le avec : openssl rand -hex 32");
  }
  return secret;
}

export function getTursoConfig(): { url: string; authToken?: string } {
  const url = requireEnv("TURSO_DATABASE_URL");
  const isLocalFile = url.startsWith("file:");
  if (!isLocalFile && !/^(libsql|https?):\/\//.test(url)) {
    throw new ConfigError(
      "TURSO_DATABASE_URL doit commencer par libsql:// (Turso), https:// (Turso HTTP) ou file: (développement local).",
    );
  }
  const authToken = optionalEnv("TURSO_AUTH_TOKEN");
  if (!isLocalFile && !authToken) {
    throw new ConfigError(
      "TURSO_AUTH_TOKEN est manquant. Copiez le token de votre base Turso (Dashboard Turso → Database → Tokens).",
    );
  }
  return { url, authToken };
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig {
  const clientId = requireEnv("GOOGLE_CLIENT_ID");
  const clientSecret = requireEnv("GOOGLE_CLIENT_SECRET");
  const appUrl = getAppUrl();
  return {
    clientId,
    clientSecret,
    redirectUri: `${appUrl}/api/auth/social/youtube/callback`,
  };
}

export interface GitHubConfig {
  owner: string;
  repo: string;
  token: string;
  workflowFile: string;
  ref: string;
}

export function getGitHubConfig(): GitHubConfig {
  const owner = requireEnv("GITHUB_OWNER");
  const repo = requireEnv("GITHUB_REPO");
  const token = requireEnv("GITHUB_ACTIONS_TOKEN");
  return {
    owner,
    repo,
    token,
    workflowFile: "youtube-pipeline.yml",
    ref: optionalEnv("GITHUB_ACTIONS_REF") ?? "main",
  };
}

export function getGeminiApiKey(): string {
  return requireEnv("GEMINI_API_KEY");
}

export function getPixabayApiKey(): string {
  return requireEnv("PIXABAY_API_KEY");
}
