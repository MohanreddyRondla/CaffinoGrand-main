"use client";

import { cloneElement, isValidElement, useId, useState, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Skeleton placeholder while content loads. Hidden from screen readers; pair with an aria-busy region. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block animate-pulse rounded-md bg-cream", className)} />;
}

/**
 * Empty or not-yet-configured state, with an optional action. `headingLevel` keeps the page outline
 * correct: 1 when it is the whole page, 2 when it is the main content under the page h1, 3 (default)
 * inside a panel.
 */
export function EmptyState({ icon, title, description, action, className, headingLevel = 3 }: {
  icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode; className?: string; headingLevel?: 1 | 2 | 3 | 4;
}) {
  const Heading = `h${headingLevel}` as "h1" | "h2" | "h3" | "h4";
  return (
    <div className={cn("flex flex-col items-center gap-3 rounded-xl border border-dashed border-line bg-white px-6 py-10 text-center", className)}>
      {icon ? <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-brand-green-soft text-brand-green">{icon}</span> : null}
      <Heading className="font-display text-h4 font-bold text-ink">{title}</Heading>
      {description ? <p className="max-w-md text-body-sm text-ink-soft">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * Tooltip for short supplementary text on hover and keyboard focus. Never put essential
 * information only in a tooltip (not reachable on touch screens).
 * WCAG 1.4.13: it stays while the pointer is over it, and Esc hides it without moving focus.
 * The trigger (a single element) is described by the tooltip text.
 */
export function Tooltip({ text, children, side = "top" }: { text: string; children: ReactNode; side?: "top" | "bottom" }) {
  const id = useId();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const visible = (hover || focus) && !dismissed;
  const trigger = isValidElement(children)
    ? cloneElement(children as ReactElement<{ "aria-describedby"?: string }>, { "aria-describedby": id })
    : children;
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => { setHover(true); setDismissed(false); }}
      onMouseLeave={() => setHover(false)}
      onFocus={() => { setFocus(true); setDismissed(false); }}
      onBlur={() => setFocus(false)}
      onKeyDown={(e) => { if (e.key === "Escape" && visible) { e.stopPropagation(); setDismissed(true); } }}
    >
      {trigger}
      <span
        id={id}
        role="tooltip"
        className={cn(
          "absolute left-1/2 z-(--z-sticky) w-max max-w-56 -translate-x-1/2 rounded-md bg-ink px-2.5 py-1.5 text-caption text-white shadow-md",
          visible ? "block" : "hidden",
          side === "top" ? "bottom-full mb-2" : "top-full mt-2",
        )}
      >
        {text}
      </span>
    </span>
  );
}
