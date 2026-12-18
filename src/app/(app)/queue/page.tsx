import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getAgentByUserId, getQuotaInfo } from "@/lib/agents";
import { listJobsForUser } from "@/lib/jobs";
import { getUpcomingSlots } from "@/lib/format";
import { QueueClient } from "@/components/queue/queue-client";

export const metadata: Metadata = { title: "Calendrier & file d'attente" };
export const dynamic = "force-dynamic";

export default async function QueuePage() {
  const user = await requireUser();
  const agent = await getAgentByUserId(user.id);
  if (!agent) {
    throw new Error("Agent introuvable pour ce compte.");
  }
  const [jobs, quota] = await Promise.all([listJobsForUser(user.id), getQuotaInfo(agent)]);
  const plannedSlots = getUpcomingSlots(agent.preferred_times, 12);

  return <QueueClient jobs={jobs} agent={agent} quota={quota} plannedSlots={plannedSlots} />;
}
