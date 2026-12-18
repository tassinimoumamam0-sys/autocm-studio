import Link from "next/link";
import { Clapperboard } from "lucide-react";

export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const dimensions = size === "lg" ? "h-12 w-12 rounded-2xl" : size === "sm" ? "h-8 w-8 rounded-lg" : "h-10 w-10 rounded-xl";
  const icon = size === "lg" ? "h-6 w-6" : size === "sm" ? "h-4 w-4" : "h-5 w-5";
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center bg-gradient-to-br from-[#0f766e] to-[#0b4f49] text-white shadow-[0_8px_20px_-10px_rgba(15,118,110,0.9)] dark:from-[#2dd4bf] dark:to-[#0f766e] dark:text-[#042f2b] ${dimensions}`}
    >
      <Clapperboard className={icon} strokeWidth={2.2} />
      <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent" />
    </span>
  );
}

export function BrandLogo({ href = "/", subtitle = true }: { href?: string; subtitle?: boolean }) {
  return (
    <Link href={href} className="group flex items-center gap-3">
      <BrandMark />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-bold tracking-[-0.03em] text-foreground">
          Auto<span className="text-brand">CM</span>
        </span>
        {subtitle ? (
          <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
            Studio YouTube autonome
          </span>
        ) : null}
      </span>
    </Link>
  );
}
