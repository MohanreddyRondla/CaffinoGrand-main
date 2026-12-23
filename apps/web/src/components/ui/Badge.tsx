import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "success" | "warning" | "info" | "error" | "neutral" | "gold" | "green";

const tones: Record<BadgeTone, string> = {
  success: "bg-success-bg text-success-ink",
  warning: "bg-warning-bg text-warning-ink",
  info: "bg-info-bg text-info",
  error: "bg-error-bg text-error",
  neutral: "bg-cream text-ink-soft",
  gold: "bg-brand-gold-soft text-ink",
  green: "bg-brand-green-soft text-brand-green-deep",
};

/**
 * Status pill (design: "● Confirmed", "● New", "● Preparing"…): tinted background, a 6px round
 * marker (spec 3.x: 6×6 circle) and SemiBold 13px text. The marker is decorative; the text carries the meaning, so the
 * status never depends on colour alone.
 */
export function Badge({ tone = "neutral", children, dot = true, className }: { tone?: BadgeTone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex h-[25px] items-center gap-1.5 rounded-full px-2.5 text-label font-semibold whitespace-nowrap", tones[tone], className)}>
      {dot ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export { CountBadge } from "./CountBadge";
