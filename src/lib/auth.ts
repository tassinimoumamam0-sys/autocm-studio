import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { dbBatch, dbGet, dbRun } from "./db";
import { AppError, ValidationError } from "./errors";
import { signValue, verifySignedValue, hashPassword, verifyPassword, DUMMY_PASSWORD_HASH } from "./crypto";
import { DEFAULT_AGENT_VALUES } from "./schema";
import type { User } from "./types";

export const SESSION_COOKIE = "autocm_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 jours

interface SessionPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

interface UserRow extends User {
  password_hash: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

export function createSessionToken(user: Pick<User, "id" | "email">): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  return signValue(JSON.stringify(payload));
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  const raw = verifySignedValue(token);
  if (!raw) return null;
  try {
    const payload = JSON.parse(raw) as SessionPayload;
    if (!payload || typeof payload.sub !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function setSessionCookie(user: Pick<User, "id" | "email">): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, createSessionToken(user), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/** Utilisateur courant à partir du cookie de session signé (ou null). */
export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  const row = await dbGet<User>("SELECT id, email, name, created_at FROM users WHERE id = ?", [payload.sub]);
  return row;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export function validatePassword(password: string): void {
  if (typeof password !== "string" || password.length < 8) {
    throw new ValidationError("Le mot de passe doit contenir au moins 8 caractères.");
  }
  if (password.length > 200) {
    throw new ValidationError("Le mot de passe est trop long (200 caractères maximum).");
  }
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export async function registerUser(input: RegisterInput): Promise<User> {
  const name = String(input.name ?? "").trim();
  const email = normalizeEmail(String(input.email ?? ""));
  const password = String(input.password ?? "");

  if (name.length < 2) throw new ValidationError("Votre nom doit contenir au moins 2 caractères.");
  if (name.length > 80) throw new ValidationError("Votre nom est trop long (80 caractères maximum).");
  if (!isValidEmail(email)) throw new ValidationError("Adresse e-mail invalide.");
  validatePassword(password);

  const existing = await dbGet<{ id: string }>("SELECT id FROM users WHERE email = ?", [email]);
  if (existing) {
    throw new AppError("Un compte existe déjà avec cette adresse e-mail. Connectez-vous.", {
      status: 409,
      code: "EMAIL_TAKEN",
    });
  }

  const now = new Date().toISOString();
  const userId = randomUUID();
  const agentId = randomUUID();
  const passwordHash = hashPassword(password);
  const preferredTimesJson = JSON.stringify(DEFAULT_AGENT_VALUES.preferredTimes);

  try {
    await dbBatch([
      {
        sql: "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
        args: [userId, email, name, passwordHash, now],
      },
      {
        sql: `INSERT INTO agents
          (id, user_id, is_active, niche, language, voice, videos_per_day, preferred_times, mode, video_format, created_at, updated_at)
          VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          agentId,
          userId,
          DEFAULT_AGENT_VALUES.niche,
          DEFAULT_AGENT_VALUES.language,
          DEFAULT_AGENT_VALUES.voice,
          DEFAULT_AGENT_VALUES.videosPerDay,
          preferredTimesJson,
          DEFAULT_AGENT_VALUES.mode,
          DEFAULT_AGENT_VALUES.videoFormat,
          now,
          now,
        ],
      },
      {
        sql: "INSERT INTO activity_logs (id, user_id, job_id, type, message, level, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)",
        args: [
          randomUUID(),
          userId,
          "account_created",
          "Bienvenue sur AutoCM ! Connectez votre chaîne YouTube pour lancer votre premier agent.",
          "info",
          now,
        ],
      },
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/UNIQUE|unique/i.test(message)) {
      throw new AppError("Un compte existe déjà avec cette adresse e-mail. Connectez-vous.", {
        status: 409,
        code: "EMAIL_TAKEN",
      });
    }
    throw error;
  }

  return { id: userId, email, name, created_at: now };
}

export async function authenticateUser(emailInput: string, passwordInput: string): Promise<User | null> {
  const email = normalizeEmail(String(emailInput ?? ""));
  const password = String(passwordInput ?? "");
  if (!email || !password) return null;
  const row = await dbGet<UserRow>(
    "SELECT id, email, name, created_at, password_hash FROM users WHERE email = ?",
    [email],
  );
  if (!row) {
    // Même coût de calcul qu'un utilisateur existant pour limiter les attaques temporelles.
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    return null;
  }
  if (!verifyPassword(password, row.password_hash)) return null;
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at };
}

export async function touchLastLogin(userId: string): Promise<void> {
  // Les colonnes de suivi de connexion ne sont pas nécessaires au flux ; on journalise l'événement.
  try {
    await dbRun(
      "INSERT INTO activity_logs (id, user_id, job_id, type, message, level, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)",
      [randomUUID(), userId, "login", "Connexion à AutoCM.", "info", new Date().toISOString()],
    );
  } catch {
    // Ne jamais bloquer une connexion pour un échec de journalisation.
  }
}
