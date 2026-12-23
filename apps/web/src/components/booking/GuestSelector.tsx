"use client";

import { MinusIcon, PlusIcon } from "@/components/ui/icons";

/**
 * Guest count (Book a Table → "Guests"): a − n + counter with 44px round buttons and a large number.
 * `max` and the hint come from restaurant settings ("For groups above [n], use Party Hall."); nothing is
 * hard-coded here. The buttons stop at `min` and `max`, so an invalid count cannot be entered.
 */
export function GuestSelector({ value, onChange, min = 1, max, hint, label = "Guests" }: {
  value: number; onChange: (value: number) => void; min?: number; max: number; hint?: string; label?: string;
}) {
  const btn =
    "inline-flex size-11 items-center justify-center rounded-full bg-brand-green-soft text-brand-green transition-[background-color,color,scale] duration-150 " +
    "hover:bg-brand-green hover:text-white active:scale-90 disabled:cursor-not-allowed disabled:bg-cream disabled:text-line disabled:active:scale-100";
  return (
    <div className="flex flex-col gap-2">
      <span className="text-label font-semibold text-ink">{label}</span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label={label} className="inline-flex items-center gap-1 rounded-full border border-line bg-white p-1 shadow-sm">
          <button type="button" className={btn} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Decrease ${label.toLowerCase()}`}>
            <MinusIcon size={20} />
          </button>
          <output aria-live="polite" aria-label={label} className="min-w-12 px-1 text-center text-h4 font-bold text-ink tabular-nums">{value}</output>
          <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label={`Increase ${label.toLowerCase()}`}>
            <PlusIcon size={20} />
          </button>
        </div>
        <span className="text-body-sm text-ink-soft">{value === 1 ? "1 guest" : `${value} guests`}</span>
      </div>
      {hint ? <p className="text-caption text-muted">{hint}</p> : null}
    </div>
  );
}
