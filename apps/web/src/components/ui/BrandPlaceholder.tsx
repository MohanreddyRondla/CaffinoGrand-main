import Image from "next/image";
import { cn } from "@/lib/cn";

export type BrandPlaceholderTone = "deep" | "green" | "cream";

const tones: Record<BrandPlaceholderTone, { box: string; line: string; caption: string }> = {
  // On white / cream pages.
  deep: { box: "bg-brand-green-deep", line: "rgb(251 208 52 / 0.07)", caption: "text-white/85" },
  // On deep-green sections (hero, promo cards): one step lighter so the panel reads as a panel.
  green: { box: "bg-brand-green-700", line: "rgb(251 208 52 / 0.08)", caption: "text-white/85" },
  // Light, for supporting panels (Visit Us, map, gallery).
  cream: { box: "bg-cream", line: "rgb(63 114 86 / 0.06)", caption: "text-ink-soft" },
};

/**
 * Branded stand-in for a photo or map that the restaurant has not supplied yet (Phase 9.5 Step 3):
 * the Caffino Grand "G" monogram on a brand surface with a faint diagonal line texture, and an honest
 * caption ("Photo coming soon"). It never imitates food photography. Decorative unless `label` is
 * given (then it is announced as an image with that label).
 */
export function BrandPlaceholder({ tone = "deep", caption, label, className, monogram = 56 }: {
  tone?: BrandPlaceholderTone;
  /** Small text under the monogram, e.g. "Signature dish photo coming soon". */
  caption?: string;
  /** Accessible name; omit for a purely decorative panel. */
  label?: string;
  className?: string;
  /** Monogram height in px. */
  monogram?: number;
}) {
  const t = tones[tone];
  return (
    <div
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cn("relative flex flex-col items-center justify-center gap-3 overflow-hidden p-6 text-center", t.box, className)}
      style={{ backgroundImage: `repeating-linear-gradient(135deg, ${t.line} 0 1px, transparent 1px 14px)` }}
    >
      <Image src="/brand/logo-monogram.png" alt="" width={Math.round((monogram * 554) / 708)} height={monogram} className="opacity-90" />
      {caption ? <span className={cn("max-w-64 text-caption", t.caption)}>{caption}</span> : null}
    </div>
  );
}
