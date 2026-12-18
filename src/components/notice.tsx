"use client";

import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";

export type NoticeKind = "success" | "error" | "info" | "warning";

export interface NoticeState {
  kind: NoticeKind;
  message: string;
}

const STYLES: Record<NoticeKind, { box: string; icon: typeof Info }> = {
  success: { box: "border-success/25 bg-success-soft text-success", icon: CheckCircle2 },
  error: { box: "border-danger/25 bg-danger-soft text-danger", icon: AlertCircle },
  warning: { box: "border-warning/25 bg-warning-soft text-warning", icon: TriangleAlert },
  info: { box: "border-info/25 bg-info-soft text-info", icon: Info },
};

export function Notice({
  notice,
  onClose,
  className = "",
}: {
  notice: NoticeState | null;
  onClose?: () => void;
  className?: string;
}) {
  if (!notice) return null;
  const style = STYLES[notice.kind];
  const Icon = style.icon;
  return (
    <div
      role={notice.kind === "error" ? "alert" : "status"}
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${style.box} ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 break-words">{notice.message}</span>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="ml-1 inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-70 transition hover:bg-black/5 hover:opacity-100"
          aria-label="Fermer le message"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}
