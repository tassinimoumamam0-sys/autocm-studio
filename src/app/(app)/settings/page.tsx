import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getAgentByUserId } from "@/lib/agents";
import { SettingsClient } from "@/components/settings/settings-client";

export const metadata: Metadata = { title: "Réglages de l'agent" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const agent = await getAgentByUserId(user.id);
  if (!agent) {
    throw new Error("Agent introuvable pour ce compte.");
  }
  return <SettingsClient agent={agent} />;
}
