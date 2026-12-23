"use client";

import { useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

const noSubscribe = () => () => {};

/**
 * Small count bubble (cart count on the navbar, unread counts). Not shown for 0 (nothing to count).
 * When the count goes up while the page is open (e.g. after Add to Cart) it pulses once (250ms, none with
 * reduced motion). It does not pulse on page load, when a stored count first appears.
 */
export function CountBadge({ count, label, className }: { count: number; label: string; className?: string }) {
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const current = hydrated ? count : null;
  const [seen, setSeen] = useState<number | null>(current);
  const [bumps, setBumps] = useState(0);
  // Adjust state while rendering when the count changes (React's documented pattern, no effect needed).
  if (current !== seen) {
    if (seen !== null && current !== null && current > seen) setBumps((b) => b + 1);
    setSeen(current);
  }
  if (count <= 0) return null;
  return (
    <span
      key={bumps}
      aria-label={`${count} ${label}`}
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-gold px-1 text-[11px] leading-none font-bold text-ink",
        bumps > 0 && "motion-safe:animate-badge-bump",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
