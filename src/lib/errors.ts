export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, options: { status?: number; code?: string; details?: unknown } = {}) {
    super(message);
    this.name = "AppError";
    this.status = options.status ?? 500;
    this.code = options.code ?? "APP_ERROR";
    this.details = options.details;
  }
}

export class ConfigError extends AppError {
  constructor(message: string) {
    super(message, { status: 503, code: "CONFIG_ERROR" });
    this.name = "ConfigError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, { status: 400, code: "VALIDATION_ERROR", details });
    this.name = "ValidationError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "Erreur inconnue";
  }
}

/** Nettoie un message d'erreur avant stockage/affichage (longueur, secrets). */
export function sanitizeErrorMessage(error: unknown, maxLength = 1500): string {
  let message = errorMessage(error);
  const secrets = [
    process.env.AUTH_SECRET,
    process.env.CRON_SECRET,
    process.env.GEMINI_API_KEY,
    process.env.PIXABAY_API_KEY,
    process.env.GITHUB_ACTIONS_TOKEN,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.TURSO_AUTH_TOKEN,
  ].filter((value): value is string => Boolean(value && value.length >= 6));
  for (const secret of secrets) {
    message = message.split(secret).join("[masqué]");
  }
  message = message.replace(/\s+/g, " ").trim();
  if (message.length > maxLength) {
    message = `${message.slice(0, maxLength - 1)}…`;
  }
  return message || "Erreur inconnue";
}
