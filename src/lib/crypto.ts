import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { getAuthSecret } from "./env";
import { AppError } from "./errors";

const TOKEN_AAD = Buffer.from("autocm:youtube-token:v1", "utf8");
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function deriveKey(purpose: string): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(getAuthSecret(), "utf8"),
      Buffer.from("autocm:v1", "utf8"),
      Buffer.from(purpose, "utf8"),
      32,
    ),
  );
}

/** Chiffre un token (AES-256-GCM) avec une clé dérivée de AUTH_SECRET. */
export function encryptToken(plainText: string): string {
  const key = deriveKey("token-encryption");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  cipher.setAAD(TOKEN_AAD);
  const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptToken(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new AppError("Le token chiffré est corrompu ou dans un format inconnu.", {
      status: 500,
      code: "TOKEN_DECRYPT_ERROR",
    });
  }
  try {
    const key = deriveKey("token-encryption");
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
    decipher.setAAD(TOKEN_AAD);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new AppError(
      "Impossible de déchiffrer le token YouTube. Vérifiez que AUTH_SECRET n'a pas changé depuis la connexion de la chaîne.",
      { status: 500, code: "TOKEN_DECRYPT_ERROR" },
    );
  }
}

function hmacSignature(data: string): string {
  return createHmac("sha256", getAuthSecret()).update(data).digest("base64url");
}

/** Signe une chaîne avec HMAC-SHA256 : base64url(data).base64url(signature). */
export function signValue(data: string): string {
  const encoded = Buffer.from(data, "utf8").toString("base64url");
  return `${encoded}.${hmacSignature(encoded)}`;
}

/** Vérifie la signature et renvoie la donnée d'origine, ou null si invalide. */
export function verifySignedValue(signed: string | undefined | null): string | null {
  if (!signed) return null;
  const parts = signed.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  const expected = hmacSignature(encoded);
  const givenBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (givenBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(givenBuf, expectedBuf)) return null;
  try {
    return Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

/** Comparaison à temps constant de deux secrets (via leurs empreintes SHA-256). */
export function secureCompare(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return ["scrypt", SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString("base64url"), derived.toString("base64url")].join("$");
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p)) return false;
  try {
    const salt = Buffer.from(parts[4], "base64url");
    const expected = Buffer.from(parts[5], "base64url");
    const derived = scryptSync(password, salt, expected.length, {
      N: n,
      r,
      p,
      maxmem: 64 * 1024 * 1024,
    });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Hache un mot de passe factice pour égaliser le temps de réponse sur e-mail inconnu. */
export const DUMMY_PASSWORD_HASH = hashPassword("autocm-dummy-password-for-timing");

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}
