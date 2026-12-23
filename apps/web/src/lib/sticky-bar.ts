import type { FocusEvent } from "react";

/**
 * For forms with a sticky action bar at the bottom (marked data-sticky-actions): use as `onFocusCapture` on
 * an element that contains both the fields and the bar. A field that takes focus while it sits behind the bar
 * (Tab, or "next" on the phone keyboard) is scrolled up until it is clear of it. Does nothing when the bar is
 * hidden (desktop) or is not sticking.
 */
export function keepClearOfStickyBar(e: FocusEvent<HTMLElement>) {
  const bar = e.currentTarget.querySelector<HTMLElement>("[data-sticky-actions]");
  const field = e.target as HTMLElement;
  if (!bar || bar.contains(field)) return;
  const b = bar.getBoundingClientRect();
  if (b.height === 0 || getComputedStyle(bar).position !== "sticky") return;
  const overlap = field.getBoundingClientRect().bottom + 12 - b.top;
  if (overlap > 0) window.scrollBy({ top: overlap });
}
