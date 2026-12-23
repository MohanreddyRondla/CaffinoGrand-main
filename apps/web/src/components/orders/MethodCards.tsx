"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type MethodCard = { value: string; label: string; note?: string | null; icon: ReactNode; disabled?: boolean };

/**
 * Option cards from the Cart and Checkout designs ("How will you collect?", "Pickup method",
 * "Payment", mobile "Pickup time"): radio, icon, label and a small note. Selected = green border on
 * green-soft; unavailable options (Delivery, online payment before Phase 9) use the cream
 * "coming soon" style and cannot be chosen.
 */
export function MethodCards({ name, legend, hideLegend, value, onChange, options, columns = 3, className }: {
  name: string;
  legend: string;
  hideLegend?: boolean;
  value: string | null;
  onChange: (value: string) => void;
  options: MethodCard[];
  columns?: 2 | 3;
  className?: string;
}) {
  return (
    <fieldset className={className}>
      <legend className={cn(hideLegend ? "sr-only" : "float-left mb-3 w-full text-label font-semibold text-ink")}>{legend}</legend>
      <div className={cn("grid clear-both gap-3", columns === 3 ? "md:grid-cols-3" : "md:grid-cols-2", "md:gap-4")}>
        {options.map((o) => {
          const checked = value === o.value;
          return (
            <label
              key={o.value}
              className={cn(
                "flex min-h-[70px] items-center gap-3 rounded-lg border px-4 py-3 transition-colors md:min-h-[72px]",
                o.disabled
                  ? "cursor-not-allowed border-line bg-cream text-grey"
                  : checked
                    ? "cursor-pointer border-brand-green bg-brand-green-soft ring-1 ring-inset ring-brand-green"
                    : "cursor-pointer border-line bg-white hover:border-brand-green/60 active:bg-brand-green-soft",
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                disabled={o.disabled}
                onChange={() => onChange(o.value)}
                className="size-5 shrink-0 accent-brand-green"
              />
              <span className={cn("shrink-0", o.disabled ? "text-grey" : "text-brand-green")}>{o.icon}</span>
              <span className="flex min-w-0 flex-col">
                <span className={cn("text-body font-semibold", o.disabled ? "text-grey" : "text-ink")}>{o.label}</span>
                {o.note ? <span className={cn("text-caption", o.disabled ? "text-grey" : "text-ink-soft")}>{o.note}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
