"use client";

import { cn } from "@/lib/cn";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";

/**
 * − n + stepper (02 Atoms → Quantity stepper): white box with a green border, soft-green square
 * buttons. lg = 108×40 (32px buttons), sm = 92×32 (24px buttons). Each button's touch area is
 * extended invisibly to 44×44 (Phase 9.5 Step 4), so the designed size stays the same.
 */
export function QuantitySelector({ value, onChange, min = 1, max = 99, label = "Quantity", size = "lg", disabled, className }: {
  value: number; onChange: (value: number) => void; min?: number; max?: number; label?: string; size?: "sm" | "lg"; disabled?: boolean; className?: string;
}) {
  const btn = cn(
    "relative inline-flex items-center justify-center rounded-sm bg-brand-green-soft text-brand-green transition-[background-color,color,scale] hover:bg-brand-green-soft-hover active:scale-90 active:bg-line disabled:active:scale-100",
    "disabled:cursor-not-allowed disabled:bg-cream disabled:text-line",
    "after:absolute after:content-['']",
    size === "lg" ? "size-8 after:-inset-1.5" : "size-6 after:-inset-2.5",
  );
  return (
    <div role="group" aria-label={label} className={cn("inline-flex items-center justify-between gap-1 rounded-md border border-brand-green bg-white p-1", disabled && "opacity-60", className)}>
      <button type="button" className={btn} disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Decrease ${label.toLowerCase()}`}>
        <MinusIcon size={size === "lg" ? 18 : 16} />
      </button>
      <output aria-live="polite" aria-label={label} className="w-7 text-center text-body font-semibold text-ink tabular-nums">
        {value}
      </output>
      <button type="button" className={btn} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label={`Increase ${label.toLowerCase()}`}>
        <PlusIcon size={size === "lg" ? 18 : 16} />
      </button>
    </div>
  );
}
