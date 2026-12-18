import { getGitHubConfig } from "./env";
import { AppError, sanitizeErrorMessage } from "./errors";

export interface WorkflowDispatchResult {
  owner: string;
  repo: string;
  ref: string;
  workflowFile: string;
}

function parseGitHubError(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const record = body as { message?: unknown; documentation_url?: unknown; errors?: unknown };
    const base = typeof record.message === "string" ? record.message : fallback;
    if (Array.isArray(record.errors) && record.errors.length > 0) {
      const details = record.errors
        .map((item) => {
          if (item && typeof item === "object" && "message" in item) return String((item as { message: unknown }).message);
          if (typeof item === "string") return item;
          return "";
        })
        .filter(Boolean)
        .join(" ; ");
      return details ? `${base} (${details})` : base;
    }
    return base;
  }
  return fallback;
}

/**
 * Déclenche le workflow GitHub Actions via workflow_dispatch.
 * Seul l'identifiant de la tâche est transmis (aucun secret, aucun contenu).
 */
export async function triggerYouTubeWorkflow(jobId: string): Promise<WorkflowDispatchResult> {
  const config = getGitHubConfig();
  const url = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
    config.repo,
  )}/actions/workflows/${encodeURIComponent(config.workflowFile)}/dispatches`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "AutoCM",
      },
      body: JSON.stringify({
        ref: config.ref,
        inputs: { jobId },
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (error) {
    throw new AppError(
      `Impossible de joindre l'API GitHub pour déclencher le workflow : ${sanitizeErrorMessage(error)}`,
      { status: 502, code: "GITHUB_DISPATCH_FAILED" },
    );
  }

  if (response.status === 204) {
    return {
      owner: config.owner,
      repo: config.repo,
      ref: config.ref,
      workflowFile: config.workflowFile,
    };
  }

  let body: unknown = null;
  let rawText = "";
  try {
    rawText = await response.text();
    body = rawText ? JSON.parse(rawText) : null;
  } catch {
    body = null;
  }
  const apiMessage = parseGitHubError(body, rawText.slice(0, 300) || response.statusText || "Erreur inconnue");
  let hint = "";
  if (response.status === 404) {
    hint =
      " Vérifiez GITHUB_OWNER, GITHUB_REPO, que le workflow .github/workflows/youtube-pipeline.yml existe sur la branche main et que le token a accès au dépôt.";
  } else if (response.status === 401 || response.status === 403) {
    hint = " Vérifiez GITHUB_ACTIONS_TOKEN et ses permissions (Actions : Read and write ; Contents : Read).";
  } else if (response.status === 422) {
    hint = " Le workflow n'accepte peut-être pas l'entrée jobId ou la branche configurée n'existe pas.";
  }
  throw new AppError(`Déclenchement GitHub Actions échoué (HTTP ${response.status}) : ${apiMessage}.${hint}`, {
    status: 502,
    code: "GITHUB_DISPATCH_FAILED",
  });
}
