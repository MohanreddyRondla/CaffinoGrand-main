"use client";

import { cn } from "@/lib/cn";

/** Slot availability as returned by the API. */
export type SlotStatus = "AVAILABLE" | "NEEDS_APPROVAL" | "BOOKED" | "FULL";

export type TimeSlot = { value: string; label: string; status: SlotStatus };

const statusText: Record<SlotStatus, string> = {
  AVAILABLE: "Available",
  NEEDS_APPROVAL: "Needs approval",
  BOOKED: "Booked",
  FULL: "Full",
};

/**
 * Time slot cards (02 Atoms → Time slot; Book a Table "Time", Checkout "Pickup time"):
 * 59px tall, time 16/600 over a 12px status line, in an even grid with an 8px gap (three across on a
 * 320px phone). The selected card is filled green with a shadow.
 * Available and Needs-approval slots can be chosen; Booked and Full cannot. Every pill states its
 * status in text. (The design's legend uses a different needs-approval swatch than the pill; the
 * pill colours are used for both here so the legend matches what people see.)
 */
export function TimeSlotPicker({ label = "Time", slots, value, onChange, showLegend = true, describedBy, invalid }: {
  label?: string; slots: TimeSlot[]; value: string | null; onChange: (value: string) => void; showLegend?: boolean;
  /** Id of an error or hint that describes the group (e.g. "Choose a time"). */
  describedBy?: string;
  invalid?: boolean;
}) {
  const open = slots.filter((s) => s.status !== "BOOKED" && s.status !== "FULL");
  const tabStop = open.find((s) => s.value === value)?.value ?? open[0]?.value;
  const move = (from: string, key: string, group: HTMLElement | null) => {
    const i = open.findIndex((s) => s.value === from);
    const next =
      key === "Home" ? open[0]
        : key === "End" ? open[open.length - 1]
          : key === "ArrowRight" || key === "ArrowDown" ? open[(i + 1) % open.length]
            : open[(i - 1 + open.length) % open.length];
    if (!next) return;
    onChange(next.value);
    group?.querySelector<HTMLButtonElement>(`[data-slot="${CSS.escape(next.value)}"]`)?.focus();
  };
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={label} aria-describedby={describedBy} aria-invalid={invalid || undefined}
        className="grid grid-cols-[repeat(auto-fill,minmax(78px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(96px,1fr))]">
        {slots.map((slot) => {
          const selected = value === slot.value;
          const blocked = slot.status === "BOOKED" || slot.status === "FULL";
          return (
            <button
              key={slot.value}
              type="button"
              role="radio"
              data-slot={slot.value}
              tabIndex={slot.value === tabStop ? 0 : -1}
              onKeyDown={(e) => {
                if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(e.key)) {
                  e.preventDefault();
                  move(slot.value, e.key, e.currentTarget.parentElement);
                }
              }}
              aria-checked={selected}
              aria-label={`${slot.label}, ${selected ? "selected" : statusText[slot.status]}`}
              disabled={blocked}
              onClick={() => onChange(slot.value)}
              className={cn(
                "flex h-[59px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1",
                "transition-[color,background-color,border-color,box-shadow,scale] duration-200 enabled:active:scale-[0.97]",
                selected && "border-brand-green bg-brand-green text-white shadow-md",
                !selected && slot.status === "AVAILABLE" && "border-line bg-white text-ink hover:border-brand-green hover:shadow-sm active:bg-brand-green-soft",
                !selected && slot.status === "NEEDS_APPROVAL" && "border-brand-gold bg-brand-gold-soft text-ink hover:border-brand-gold-hover hover:shadow-sm",
                blocked && "cursor-not-allowed border-line bg-cream text-grey",
              )}
            >
              <span className={cn("text-body leading-[1.2] font-semibold", blocked && "line-through decoration-grey/70")}>{slot.label}</span>
              <span className={cn("text-caption", selected ? "text-white/90" : blocked ? "text-grey" : "text-ink-soft")}>
                {selected ? "Selected" : statusText[slot.status]}
              </span>
            </button>
          );
        })}
      </div>
      {showLegend ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-soft" aria-label="Slot legend">
          <li className="flex items-center gap-1.5"><span className="size-3 rounded-sm border border-line bg-white" aria-hidden="true" />Available</li>
          <li className="flex items-center gap-1.5"><span className="size-3 rounded-sm border border-brand-green bg-brand-green" aria-hidden="true" />Selected</li>
          <li className="flex items-center gap-1.5"><span className="size-3 rounded-sm border border-brand-gold bg-brand-gold-soft" aria-hidden="true" />Needs approval</li>
          <li className="flex items-center gap-1.5"><span className="size-3 rounded-sm border border-line bg-cream" aria-hidden="true" />Booked / Full</li>
        </ul>
      ) : null}
    </div>
  );
}
