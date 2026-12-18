import { optionalEnv } from "./env";
import type { EnvCheckItem } from "./types";

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Vérifie côté serveur la présence et la validité des variables d'environnement.
 * Ne renvoie JAMAIS les valeurs : uniquement des booléens et des indications.
 */
export function getEnvReport(): EnvCheckItem[] {
  const appUrl = optionalEnv("NEXT_PUBLIC_APP_URL");
  const authSecret = optionalEnv("AUTH_SECRET");
  const tursoUrl = optionalEnv("TURSO_DATABASE_URL");
  const tursoToken = optionalEnv("TURSO_AUTH_TOKEN");
  const geminiKey = optionalEnv("GEMINI_API_KEY");
  const pixabayKey = optionalEnv("PIXABAY_API_KEY");
  const cronSecret = optionalEnv("CRON_SECRET");
  const githubOwner = optionalEnv("GITHUB_OWNER");
  const githubRepo = optionalEnv("GITHUB_REPO");
  const githubToken = optionalEnv("GITHUB_ACTIONS_TOKEN");
  const googleClientId = optionalEnv("GOOGLE_CLIENT_ID");
  const googleClientSecret = optionalEnv("GOOGLE_CLIENT_SECRET");

  const isLocalDb = Boolean(tursoUrl && tursoUrl.startsWith("file:"));
  const tursoUrlValid = Boolean(tursoUrl && (isLocalDb || /^(libsql|https?):\/\//.test(tursoUrl)));
  const cronValid = Boolean(cronSecret && cronSecret.length >= 16);
  const githubOwnerValid = Boolean(githubOwner && /^[A-Za-z0-9-]+$/.test(githubOwner));
  const githubRepoValid = Boolean(githubRepo && /^[A-Za-z0-9._-]+$/.test(githubRepo));

  const items: EnvCheckItem[] = [
    {
      key: "NEXT_PUBLIC_APP_URL",
      label: "URL publique de l'application",
      group: "base",
      configured: Boolean(appUrl),
      valid: Boolean(appUrl && isHttpUrl(appUrl)),
      hint: "URL Vercel de production, sans slash final (ex. https://autocm.vercel.app).",
    },
    {
      key: "AUTH_SECRET",
      label: "Secret de session & chiffrement",
      group: "base",
      configured: Boolean(authSecret),
      valid: Boolean(authSecret && authSecret.length >= 32),
      hint: "Au moins 32 caractères (openssl rand -base64 48). Sert aussi à chiffrer les tokens YouTube en AES-256-GCM.",
    },
    {
      key: "TURSO_DATABASE_URL",
      label: "URL de la base Turso",
      group: "base",
      configured: Boolean(tursoUrl),
      valid: tursoUrlValid,
      hint: "libsql://… en production, file:local.db en développement local.",
    },
    {
      key: "TURSO_AUTH_TOKEN",
      label: "Token Turso",
      group: "base",
      configured: Boolean(tursoToken),
      valid: Boolean(tursoToken) || isLocalDb,
      optional: isLocalDb,
      hint: "Token de base Turso. Non requis uniquement avec une base locale file:.",
    },
    {
      key: "GEMINI_API_KEY",
      label: "Clé API Google Gemini",
      group: "ia",
      configured: Boolean(geminiKey),
      valid: Boolean(geminiKey),
      hint: "Clé gratuite Google AI Studio pour Gemini (gemini-3.5-flash-lite, repli gemini-3.1-flash-lite).",
    },
    {
      key: "PIXABAY_API_KEY",
      label: "Clé API Pixabay",
      group: "ia",
      configured: Boolean(pixabayKey),
      valid: Boolean(pixabayKey),
      hint: "Clé gratuite Pixabay (à mettre sur Vercel et dans les secrets GitHub Actions).",
    },
    {
      key: "CRON_SECRET",
      label: "Secret du planificateur",
      group: "automation",
      configured: Boolean(cronSecret),
      valid: cronValid,
      hint: "Au moins 16 caractères (openssl rand -hex 32). Envoyé en Bearer par cron-job.org et GitHub Actions.",
    },
    {
      key: "GITHUB_OWNER",
      label: "Propriétaire du dépôt GitHub",
      group: "automation",
      configured: Boolean(githubOwner),
      valid: githubOwnerValid,
      hint: "Votre nom d'utilisateur ou celui de l'organisation qui héberge le dépôt.",
    },
    {
      key: "GITHUB_REPO",
      label: "Nom du dépôt GitHub",
      group: "automation",
      configured: Boolean(githubRepo),
      valid: githubRepoValid,
      hint: "Dépôt contenant .github/workflows/youtube-pipeline.yml.",
    },
    {
      key: "GITHUB_ACTIONS_TOKEN",
      label: "Token GitHub Actions",
      group: "automation",
      configured: Boolean(githubToken),
      valid: Boolean(githubToken),
      hint: "PAT fin (fine-grained) avec Actions: Read and write sur le dépôt.",
    },
    {
      key: "GOOGLE_CLIENT_ID",
      label: "Google OAuth Client ID",
      group: "youtube",
      configured: Boolean(googleClientId),
      valid: Boolean(googleClientId),
      hint: "Identifiant client OAuth 2.0 (type Application Web) dans Google Cloud Console.",
    },
    {
      key: "GOOGLE_CLIENT_SECRET",
      label: "Google OAuth Client Secret",
      group: "youtube",
      configured: Boolean(googleClientSecret),
      valid: Boolean(googleClientSecret),
      hint: "Secret du client OAuth Google. Nécessaire pour échanger et rafraîchir les tokens YouTube.",
    },
  ];

  return items;
}

export function envReportSummary(items: EnvCheckItem[]): { ready: number; total: number; allValid: boolean } {
  const required = items.filter((item) => !item.optional);
  const ready = required.filter((item) => item.configured && item.valid).length;
  return { ready, total: required.length, allValid: ready === required.length };
}
