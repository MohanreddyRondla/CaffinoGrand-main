"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

export type DateOption = {
  /** ISO date (yyyy-mm-dd) in restaurant time. */
  value: string;
  disabled?: boolean;
  /** Short reason shown to screen readers when disabled, e.g. "Closed". */
  disabledReason?: string;
};

const TZ = "Asia/Kolkata";

function labelFor(iso: string, todayIso: string): { top: string; day: string; month: string; full: string } {
  const d = new Date(`${iso}T00:00:00+05:30`);
  const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: TZ }).format(d);
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: TZ }).format(d);
  const month = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: TZ }).format(d);
  const full = new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone: TZ }).format(d);
  const tomorrow = new Date(new Date(`${todayIso}T00:00:00+05:30`).getTime() + 86_400_000);
  const tomorrowIso = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(tomorrow);
  const top = iso === todayIso ? "Today" : iso === tomorrowIso ? "Tomorrow" : weekday;
  return { top, day, month, full };
}

/** Today's date in India as yyyy-mm-dd. */
export function todayInIndia(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

/**
 * Row of date cards (Book a Table → "Date & guests"): weekday (or Today / Tomorrow), day and month.
 * A radio group: arrow keys move between dates. The available dates come from the API (booking window,
 * closed days). All cards have the same width; when they do not fit, the row scrolls sideways inside
 * its own box with snap points, and the selected date is kept in view so it is never left half hidden.
 */
export function DatePicker({ label = "Date", dates, value, onChange, today = todayInIndia() }: {
  label?: string; dates: DateOption[]; value: string | null; onChange: (iso: string) => void; today?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabled = dates.map((d, i) => (d.disabled ? -1 : i)).filter((i) => i >= 0);

  function move(from: number, delta: number) {
    const pos = enabled.indexOf(from);
    const next = enabled[(pos + delta + enabled.length) % enabled.length];
    refs.current[next]?.focus();
    onChange(dates[next].value);
  }

  useEffect(() => {
    const i = dates.findIndex((d) => d.value === value);
    // Within the row only (block: "nearest" does not move the page). Not available in every test environment.
    if (i >= 0) refs.current[i]?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [value, dates]);

  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 flex snap-x scroll-px-1 gap-2 overflow-x-auto scroll-smooth px-1 pt-1 pb-2 [scrollbar-width:thin]">
      {dates.map((d, i) => {
        const l = labelFor(d.value, today);
        const selected = value === d.value;
        const focusable = selected || (value === null && i === enabled[0]);
        return (
          <button
            key={d.value}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${l.full}${d.disabled ? `, ${d.disabledReason ?? "unavailable"}` : ""}`}
            disabled={d.disabled}
            tabIndex={focusable ? 0 : -1}
            onClick={() => onChange(d.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); move(i, 1); }
              if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); move(i, -1); }
            }}
            className={cn(
              "flex w-[76px] shrink-0 snap-start flex-col items-center gap-0.5 rounded-xl border px-1 py-2.5",
              "transition-[color,background-color,border-color,box-shadow,scale] duration-200 enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45",
              selected
                ? "border-brand-green bg-brand-green text-white shadow-md"
                : "border-line bg-white text-ink enabled:hover:border-brand-green/60 enabled:hover:shadow-sm enabled:active:bg-brand-green-soft",
            )}
          >
            <span className={cn("text-caption font-semibold", selected ? "text-white" : "text-ink-soft")}>{l.top}</span>
            <span className="text-h4 leading-tight font-bold tabular-nums">{l.day}</span>
            <span className={cn("text-caption font-semibold", selected ? "text-white" : "text-ink-soft")}>{l.month}</span>
            {/* Gold marker under the selected date: a second cue besides the green fill. */}
            <span aria-hidden="true" className={cn("mt-1 h-[3px] w-6 rounded-full transition-colors duration-200", selected ? "bg-brand-gold" : "bg-transparent")} />
          </button>
        );
      })}
    </div>
  );
}
