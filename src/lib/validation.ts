import { z } from "zod";
import { ValidationError } from "./errors";

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères.").max(80, "Le nom est trop long."),
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide.").max(254),
  password: z
    .string()
    .min(8, "Le mot de passe doit contenir au moins 8 caractères.")
    .max(200, "Le mot de passe est trop long."),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
  password: z.string().min(1, "Le mot de passe est requis.").max(200),
});

export const agentUpdateSchema = z
  .strictObject({
    isActive: z.boolean().optional(),
    niche: z
      .string()
      .trim()
      .min(10, "La thématique doit contenir au moins 10 caractères.")
      .max(1200, "La thématique est trop longue (1200 caractères maximum).")
      .optional(),
    language: z.enum(["fr", "en"], { message: "Langue non supportée." }).optional(),
    voice: z.string().trim().min(1).max(80).optional(),
    videosPerDay: z
      .number({ message: "La fréquence doit être un nombre." })
      .int("La fréquence doit être un entier.")
      .min(1, "Au moins 1 vidéo par jour.")
      .max(10, "10 vidéos par jour maximum.")
      .optional(),
    preferredTimes: z
      .array(z.string().regex(timeRegex, "Format d'heure attendu : HH:MM (ex. 09:00)."))
      .min(1, "Ajoutez au moins une heure préférée.")
      .max(6, "6 heures préférées maximum.")
      .optional(),
    mode: z.enum(["approval", "auto"], { message: "Mode de publication invalide." }).optional(),
    videoFormat: z.enum(["vertical", "horizontal"], { message: "Format vidéo invalide." }).optional(),
  });

export const callbackSchema = z.object({
  jobId: z.string().trim().min(8, "jobId manquant.").max(80),
  status: z.enum(["generating", "published", "failed"]),
  youtubeVideoId: z.string().trim().min(5).max(64).optional(),
  errorMessage: z.string().max(8000).optional(),
  workflowRunUrl: z.string().trim().url().max(500).optional(),
});

export const cronRequestSchema = z
  .object({
    userId: z.string().trim().min(8).max(80).optional(),
  })
  .partial();

export type RegisterInputSchema = z.infer<typeof registerSchema>;
export type LoginInputSchema = z.infer<typeof loginSchema>;
export type AgentUpdateSchema = z.infer<typeof agentUpdateSchema>;
export type CallbackSchema = z.infer<typeof callbackSchema>;

/** Valide une entrée avec Zod et lève une ValidationError explicite (premier message). */
export function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path?.length ? `${firstIssue.path.join(".")} : ` : "";
    throw new ValidationError(`${path}${firstIssue?.message ?? "Données invalides."}`);
  }
  return result.data;
}
