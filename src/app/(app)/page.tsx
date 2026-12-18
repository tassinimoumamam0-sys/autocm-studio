import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getAgentByUserId, getQuotaInfo } from "@/lib/agents";
import { getTodayJobsForUser } from "@/lib/jobs";
import { listActivities } from "@/lib/activity";
import { getEnvReport, envReportSummary } from "@/lib/env-check";
import { getPublicYouTubeAccount } from "@/lib/youtube";
import { getUpcomingSlots } from "@/lib/format";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const metadata: Metadata = { title: "Tableau de bord" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const agent = await getAgentByUserId(user.id);
  if (!agent) {
    throw new Error("Agent introuvable pour ce compte. Déconnectez-vous puis reconnectez-vous.");
  }
  const [youtube, quota, todayJobs, activities] = await Promise.all([
    getPublicYouTubeAccount(user.id),
    getQuotaInfo(agent),
    getTodayJobsForUser(user.id),
    listActivities(user.id, 8),
  ]);
  const envItems = getEnvReport();
  const summary = envReportSummary(envItems);
  const plannedSlots = getUpcomingSlots(agent.preferred_times, 5);

  return (
    <DashboardClient
      userName={user.name}
      agent={agent}
      youtube={youtube}
      envItems={envItems}
      envSummary={summary}
      quota={quota}
      todayJobs={todayJobs}
      activities={activities}
      plannedSlots={plannedSlots}
    />
  );
}
