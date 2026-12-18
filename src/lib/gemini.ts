import { getGeminiApiKey } from "./env";
import { AppError, sanitizeErrorMessage } from "./errors";
import { APP_TIMEZONE, VIDEO_FORMATS } from "./constants";
import type { LanguageCode, VideoFormat } from "./types";

export interface GeneratedVideoContent {
  title: string;
  description: string;
  tags: string[];
  voiceoverScript: string;
  pixabaySearchQueries: string[];
}

// Gemini 2.5 Flash n'est plus accessible aux nouvelles clés (déc. 2026).
// On essaie le modèle recommandé par Google, puis un modèle stable de repli.
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] as const;
const GEMINI_ENDPOINT = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const GEMINI_ATTEMPT_TIMEOUT_MS = 30_000;
const GEMINI_TOTAL_BUDGET_MS = 80_000;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    description: { type: "STRING" },
    tags: { type: "ARRAY", items: { type: "STRING" } },
    voiceover_script: { type: "STRING" },
    pixabay_search_queries: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["title", "description", "tags", "voiceover_script", "pixabay_search_queries"],
  propertyOrdering: ["title", "description", "tags", "voiceover_script", "pixabay_search_queries"],
};

const SYSTEM_PROMPT = `Tu es le rédacteur en chef et scénariste vidéo d'AutoCM, un studio de contenus YouTube automatisé.
Tu produis des vidéos courtes d'information utiles, crédibles et concrètes, pensées pour une audience d'Afrique de l'Ouest (en particulier le Bénin) et de la diaspora.
Tu ne promets jamais de gains faciles, tu n'inventes pas de chiffres précis non vérifiables, tu évites les affirmations dangereuses ou trompeuses.
Tu réponds UNIQUEMENT avec un objet JSON strict, sans texte autour, sans balises Markdown.`;

function buildUserPrompt(params: {
  niche: string;
  language: LanguageCode;
  format: VideoFormat;
  recentTitles: string[];
  now: Date;
}): string {
  const languageLabel = params.language === "fr" ? "français" : "anglais";
  const formatInfo = VIDEO_FORMATS[params.format];
  const recent =
    params.recentTitles.length > 0
      ? params.recentTitles.map((title) => `- ${title}`).join("\n")
      : "(aucune pour le moment)";
  const today = new Intl.DateTimeFormat("fr-FR", {
    timeZone: APP_TIMEZONE,
    dateStyle: "full",
  }).format(params.now);

  return `Date du jour : ${today}.
Thématique / niche de la chaîne : ${params.niche}
Langue de la vidéo : ${languageLabel} (code "${params.language}").
Format : ${formatInfo.label} ${formatInfo.ratio}.

Rédige le contenu complet d'une nouvelle vidéo YouTube d'environ 60 à 75 secondes à l'oral.
Contraintes par champ :
1. "title" : accrocheur, fidèle au contenu, 55 à 90 caractères, en ${languageLabel}, sans emojis ni majuscules abusives.
2. "description" : 2 à 4 paragraphes utiles en ${languageLabel}, 500 à 1100 caractères, se terminant par 3 à 5 hashtags pertinents. Aucune URL, aucun mensonge.
3. "tags" : 8 à 12 mots-clés courts en ${languageLabel} (et quelques-uns en anglais si utile), sans le symbole #.
4. "voiceover_script" : 150 à 200 mots en ${languageLabel}, ton oral naturel et rythmé pour une voix off.
   - Commence par une accroche forte dès la première phrase.
   - Donne des exemples concrets et actionnables adaptés au Bénin / Afrique de l'Ouest.
   - Termine par un appel à l'action (s'abonner, commenter, partager).
   - Aucune indication de mise en scène, aucun crochet, aucun emoji, aucun markdown, aucune URL, aucun numéro d'article.
5. "pixabay_search_queries" : 4 à 6 requêtes de recherche VISUELLES, EN ANGLAIS uniquement, de 1 à 4 mots, sans nom de marque, pour trouver des clips B-roll libres de droits sur Pixabay (ex. "solar panels africa", "small business owner", "smartphone payment", "city skyline sunrise").

Évite de répéter les sujets des vidéos récentes suivantes :
${recent}

Réponds avec ce JSON strict :
{"title":"...","description":"...","tags":["..."],"voiceover_script":"...","pixabay_search_queries":["..."]}`;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = withoutFence.indexOf("{");
  const end = withoutFence.lastIndexOf("}");
  const candidate = start >= 0 && end > start ? withoutFence.slice(start, end + 1) : withoutFence;
  try {
    return JSON.parse(candidate);
  } catch {
    throw new AppError("Gemini n'a pas renvoyé un JSON valide pour le script.", {
      status: 502,
      code: "GEMINI_INVALID_JSON",
    });
  }
}

function normalizeContent(raw: unknown): GeneratedVideoContent {
  if (!raw || typeof raw !== "object") {
    throw new AppError("La réponse de Gemini est vide ou mal formée.", {
      status: 502,
      code: "GEMINI_INVALID_CONTENT",
    });
  }
  const data = raw as Record<string, unknown>;
  const title = typeof data.title === "string" ? data.title.trim().slice(0, 100) : "";
  const description = typeof data.description === "string" ? data.description.trim().slice(0, 5000) : "";
  const voiceoverScript =
    typeof data.voiceover_script === "string" ? data.voiceover_script.trim().slice(0, 6000) : "";

  const rawTags = Array.isArray(data.tags) ? data.tags : [];
  const seenTags = new Set<string>();
  const tags: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== "string") continue;
    const tag = item.replace(/^#+/, "").trim().replace(/\s+/g, " ").slice(0, 45);
    const key = tag.toLowerCase();
    if (!tag || seenTags.has(key)) continue;
    seenTags.add(key);
    tags.push(tag);
    if (tags.length >= 15) break;
  }

  const rawQueries = Array.isArray(data.pixabay_search_queries) ? data.pixabay_search_queries : [];
  const seenQueries = new Set<string>();
  const queries: string[] = [];
  for (const item of rawQueries) {
    if (typeof item !== "string") continue;
    const query = item
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    if (!query || !/^[\x20-\x7E]+$/.test(query)) continue; // requêtes anglaises / ASCII uniquement
    const key = query.toLowerCase();
    if (seenQueries.has(key)) continue;
    seenQueries.add(key);
    queries.push(query);
    if (queries.length >= 5) break;
  }
  const fallbacks = ["africa business", "solar energy", "technology office", "city sunrise", "smartphone africa"];
  for (const fallback of fallbacks) {
    if (queries.length >= 4) break;
    if (!seenQueries.has(fallback)) {
      seenQueries.add(fallback);
      queries.push(fallback);
    }
  }

  if (title.length < 8) {
    throw new AppError("Gemini a produit un titre trop court ou manquant.", {
      status: 502,
      code: "GEMINI_INVALID_CONTENT",
    });
  }
  if (voiceoverScript.length < 120) {
    throw new AppError("Gemini a produit un script de voix off trop court ou manquant.", {
      status: 502,
      code: "GEMINI_INVALID_CONTENT",
    });
  }
  if (description.length < 30) {
    throw new AppError("Gemini a produit une description trop courte ou manquante.", {
      status: 502,
      code: "GEMINI_INVALID_CONTENT",
    });
  }
  if (tags.length === 0) {
    tags.push("AutoCM", "Afrique", "Bénin");
  }
  return { title, description, tags, voiceoverScript, pixabaySearchQueries: queries };
}

/**
 * Appelle Gemini (gemini-3.5-flash-lite, repli gemini-3.1-flash-lite) et renvoie un contenu strictement normalisé.
 * La clé est envoyée dans l'en-tête x-goog-api-key (jamais dans l'URL).
 */
export async function generateVideoContent(params: {
  niche: string;
  language: LanguageCode;
  format: VideoFormat;
  recentTitles: string[];
  now?: Date;
}): Promise<GeneratedVideoContent> {
  const apiKey = getGeminiApiKey();
  const now = params.now ?? new Date();
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: buildUserPrompt({
              niche: params.niche,
              language: params.language,
              format: params.format,
              recentTitles: params.recentTitles,
              now,
            }),
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.9,
      topP: 0.95,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const startedAt = Date.now();
  let lastError: unknown = null;

  modelLoop: for (const model of GEMINI_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const remaining = GEMINI_TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remaining < 5_000) {
        lastError ??= new AppError("Délai de génération Gemini dépassé.", {
          status: 502,
          code: "GEMINI_ERROR",
        });
        break modelLoop;
      }

      let response: Response;
      try {
        response = await fetch(GEMINI_ENDPOINT(model), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(Math.min(GEMINI_ATTEMPT_TIMEOUT_MS, remaining)),
          cache: "no-store",
        });
      } catch (error) {
        lastError = error;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1_200));
          continue;
        }
        break; // modèle injoignable → modèle de repli
      }

      if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        try {
          const errorBody = (await response.json()) as { error?: { message?: string; status?: string } };
          if (errorBody.error?.message) detail = `HTTP ${response.status} — ${errorBody.error.message}`;
        } catch {
          // ignore
        }
        const httpError = new AppError(`Gemini API a échoué : ${detail}`, {
          status: 502,
          code: "GEMINI_ERROR",
        });
        lastError = httpError;
        if (response.status === 404) break; // modèle retiré → modèle de repli
        if (response.status === 429 || response.status >= 500) {
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 1_500));
            continue;
          }
          break; // modèle surchargé → modèle de repli
        }
        throw httpError; // clé invalide, requête invalide, etc.
      }

      try {
        const payload = (await response.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
            finishReason?: string;
          }>;
          promptFeedback?: { blockReason?: string };
        };

        if (payload.promptFeedback?.blockReason) {
          throw new AppError(
            `Gemini a bloqué la génération (raison : ${payload.promptFeedback.blockReason}). Reformulez la thématique.`,
            { status: 502, code: "GEMINI_BLOCKED" },
          );
        }
        const candidate = payload.candidates?.[0];
        const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
        if (!text.trim()) {
          throw new AppError(
            `Gemini n'a renvoyé aucun contenu${candidate?.finishReason ? ` (finishReason : ${candidate.finishReason})` : ""}.`,
            { status: 502, code: "GEMINI_EMPTY_RESPONSE", details: { model } },
          );
        }
        const parsed = extractJson(text);
        return normalizeContent(parsed);
      } catch (error) {
        // Un blocage de sécurité n'est pas réessayable.
        if (error instanceof AppError && error.code === "GEMINI_BLOCKED") throw error;
        lastError = error;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1_200));
          continue;
        }
        break; // réponse inexploitable → modèle de repli
      }
    }
  }

  if (lastError instanceof AppError && lastError.code !== "GEMINI_ERROR") {
    throw lastError;
  }
  const detail = sanitizeErrorMessage(lastError);
  throw new AppError(`Impossible de générer le script avec Gemini : ${detail}`, {
    status: 502,
    code: "GEMINI_ERROR",
  });
}
