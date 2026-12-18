import { Loader2 } from "lucide-react";
import { JOB_STATUS_META } from "@/lib/constants";
import type { JobStatus } from "@/lib/types";

const TONE_CLASSES: Record<string, string> = {
  amber: "bg-warning-soft text-warning",
  blue: "bg-info-soft text-info",
  violet: "bg-brand-soft text-brand",
  green: "bg-success-soft text-success",
  red: "bg-danger-soft text-danger",
  neutral: "bg-surface-strong text-muted",
};

const TONE_DOTS: Record<string, string> = {
  amber: "bg-warning",
  blue: "bg-info",
  violet: "bg-brand",
  green: "bg-success",
  red: "bg-danger",
  neutral: "bg-muted",
};

export function StatusBadge({ status }: { status: JobStatus }) {
  const meta = JOB_STATUS_META[status] ?? { label: status, tone: "neutral" };
  return (
    <span className={`badge whitespace-nowrap ${TONE_CLASSES[meta.tone]}`}>
      {status === "generating" || status === "queued" ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <span className={`h-1.5 w-1.5 rounded-full ${TONE_DOTS[meta.tone]}`} />
      )}
      {meta.label}
    </span>
  );
}
