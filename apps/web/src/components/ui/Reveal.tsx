"use client";

import { createElement, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { observeOnce, revealsEnabled } from "@/lib/reveal";

export type RevealVariant = "up" | "fade" | "scale";

/**
 * Marks an element that is below the screen as "pending" (hidden by CSS) and reveals it once when it scrolls
 * into view. Content is never hidden without this script, on the server, with reduced motion, or when it is
 * already on screen at load: in all those cases the element is simply left as rendered. The state lives in a
 * data attribute, so nothing re-renders.
 */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !revealsEnabled()) return;
    // Already in (or above) the viewport: show it as it is, without a flash of hiding.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.dataset.revealState = "pending";
    return observeOnce(el, () => { el.dataset.revealState = "shown"; });
  }, []);
  return ref;
}

/**
 * Scroll reveal for a block: fades in and rises 20px ("up", default), only fades ("fade"), or fades in from
 * 96% ("scale", for images). `delay` (ms) staggers neighbours: use 60–120ms steps and keep the total short.
 * It animates only opacity and transform, takes its final space from the start (no layout shift) and plays once.
 */
export function Reveal({ as = "div", variant = "up", delay = 0, className, style, children, ...rest }: {
  as?: "div" | "section" | "li" | "article" | "figure" | "p" | "ul";
  variant?: RevealVariant;
  /** Extra delay in milliseconds, for staggering siblings. */
  delay?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  const ref = useReveal<HTMLElement>();
  return createElement(as, { ...rest, ref, "data-reveal": variant, className, style: delay ? { ...style, "--reveal-delay": `${delay}ms` } as CSSProperties : style }, children);
}

/**
 * Heading text that reveals word by word (each word fades and rises, 55ms apart). Use it inside a heading for
 * hero, promotional and section titles only. The words stay ordinary text separated by spaces, so the heading
 * reads and is announced exactly as before. `immediate` plays on load (above the fold) instead of on scroll.
 */
export function RevealText({ text, immediate = false, className }: { text: string; immediate?: boolean; className?: string }) {
  const ref = useReveal<HTMLSpanElement>();
  const words = text.split(" ");
  return (
    <span ref={immediate ? undefined : ref} data-reveal="words" data-reveal-immediate={immediate || undefined} className={cn(className)}>
      {/* Flat: word, space, word … with the spaces as direct text, so the heading's text and accessible name are unchanged. */}
      {words.flatMap((word, i) => [
        <span key={`w${i}`} className="reveal-word" style={{ "--i": i } as CSSProperties}>{word}</span>,
        i < words.length - 1 ? " " : null,
      ])}
    </span>
  );
}
