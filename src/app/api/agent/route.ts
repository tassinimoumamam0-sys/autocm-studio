import { getAgentByUserId, getQuotaInfo, updateAgent, type AgentUpdate } from "@/lib/agents";
import { getCurrentUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { DEFAULT_VOICES, isSupportedVoice } from "@/lib/constants";
import { ValidationError } from "@/lib/errors";
import { assertSameOrigin, jsonResponse, parseJsonBody, routeError, unauthorized } from "@/lib/http";
import { agentUpdateSchema, parseOrThrow } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const agent = await getAgentByUserId(user.id);
    if (!agent) return jsonResponse({ error: "Agent introuvable.", code: "AGENT_NOT_FOUND" }, 404);
    const quota = await getQuotaInfo(agent);
    return jsonResponse({ ok: true, agent, quota });
  } catch (error) {
    return routeError(error);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const current = await getAgentByUserId(user.id);
    if (!current) return jsonResponse({ error: "Agent introuvable.", code: "AGENT_NOT_FOUND" }, 404);

    const body = await parseJsonBody(request);
    const parsed = parseOrThrow(agentUpdateSchema, body);

    const language = parsed.language ?? current.language;
    const voice = parsed.voice ?? (parsed.language ? DEFAULT_VOICES[language] : current.voice);
    if (!isSupportedVoice(language, voice)) {
      throw new ValidationError("La voix choisie ne correspond pas à la langue sélectionnée.");
    }
    if (parsed.preferredTimes) {
      parsed.preferredTimes = [...new Set(parsed.preferredTimes)].sort();
    }

    const patch: AgentUpdate = {
      ...parsed,
      language,
      voice,
    };
    const updated = await updateAgent(user.id, patch);
    const quota = await getQuotaInfo(updated);

    if (parsed.isActive !== undefined && parsed.isActive !== Boolean(current.is_active)) {
      await logActivity({
        userId: user.id,
        type: parsed.isActive ? "agent_activated" : "agent_paused",
        level: "info",
        message: parsed.isActive ? "Agent activé." : "Agent mis en pause.",
      });
    } else {
      await logActivity({
        userId: user.id,
        type: "agent_updated",
        level: "info",
        message: "Réglages de l'agent mis à jour.",
      });
    }

    return jsonResponse({ ok: true, agent: updated, quota });
  } catch (error) {
    return routeError(error);
  }
}
