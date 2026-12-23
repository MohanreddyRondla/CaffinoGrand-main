"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

/**
 * The one arrow button used by every carousel: 44px, round, white with a soft shadow; green with a white icon on
 * hover. The display mode is left to the caller (e.g. "hidden lg:inline-flex"), so a "hidden" is never overridden.
 */
export function CarouselArrow({ direction, label, disabled, onClick, className = "inline-flex", style }: {
  direction: "prev" | "next"; label: string; disabled: boolean; onClick: () => void; className?: string; style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={style}
      aria-label={`${direction === "prev" ? "Previous" : "Next"}: ${label}`}
      className={cn(
        "size-11 items-center justify-center rounded-full border border-line bg-white text-brand-green shadow-md",
        "transition-[background-color,color,opacity,scale] duration-200 ease-(--ease-smooth) hover:bg-brand-green hover:text-white active:scale-90",
        // At the start / end of the row the arrow for that direction disappears.
        "disabled:pointer-events-none disabled:opacity-0",
        className,
      )}
    >
      {direction === "prev" ? <ChevronLeftIcon size={20} /> : <ChevronRightIcon size={20} />}
    </button>
  );
}

/**
 * Horizontal carousel: a native scrolling row with snap points, so swipe, trackpad and screen readers work as
 * with any list.
 *
 * Alignment
 * - Below 1024px the row bleeds to the screen edges; its inline padding (and scroll padding) equals the page
 *   gutter, so the first card starts exactly under the section title and the next card peeks in.
 * - From 1024px the row is exactly as wide as the page content. The arrows sit in the gutter, 12px outside the
 *   first and last card, at `arrowTop` (pass half the photo height for card rows). They never cover a card and
 *   are not shown on touch screens.
 * - A fade mask appears on a side only while there is more to see that way; an arrow disappears at its end.
 *
 * Behaviour: arrows move by whole cards (card + gap) × the number fully visible; ← and → when the row has
 * focus; drag with a mouse, with a short glide on release that settles on a card.
 * When everything fits it is just a row: no arrows, mask or progress bar.
 *
 * Children are the list items (`<li>`), with `snap-start`. `trackClassName` gives the layout (grid columns or flex) and gap.
 */
export function Carousel({ label, children, className, trackClassName, arrowTop = "50%", wrapOnDesktop = false }: {
  /** Accessible name of the row, e.g. "Bestsellers". */
  label: string;
  children: ReactNode;
  className?: string;
  trackClassName?: string;
  /** Vertical centre of the arrows, from the top of the row (CSS length). */
  arrowTop?: string;
  /** From 1024px, wrap onto several centred lines instead of scrolling (small tiles such as categories). */
  wrapOnDesktop?: boolean;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [state, setState] = useState({ overflow: false, atStart: true, atEnd: false, progress: 0, thumb: 1 });
  const drag = useRef<{ x: number; left: number; moved: boolean; lastX: number; lastT: number; v: number } | null>(null);
  const glide = useRef(0);

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const next = {
      overflow: max > 4, atStart: el.scrollLeft <= 4, atEnd: el.scrollLeft >= max - 4,
      progress: max > 0 ? Math.round((el.scrollLeft / max) * 100) / 100 : 0,
      thumb: el.scrollWidth > 0 ? Math.round((el.clientWidth / el.scrollWidth) * 100) / 100 : 1,
    };
    setState((prev) => (Object.keys(next).every((k) => prev[k as keyof typeof next] === next[k as keyof typeof next]) ? prev : next));
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", measure); ro?.disconnect(); cancelAnimationFrame(glide.current); };
  }, [measure]);

  /** Width of one step: a card plus the gap after it. */
  const step = () => {
    const el = track.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return 0;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    return first.getBoundingClientRect().width + gap;
  };
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const move = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const s = step();
    // Whole cards: (card + gap) × how many fit. If a card cannot be measured, most of a screen.
    const visible = s ? Math.max(1, Math.floor((el.clientWidth + (parseFloat(getComputedStyle(el).columnGap) || 0)) / s)) : 0;
    el.scrollBy({ left: dir * (s ? s * visible : Math.max(el.clientWidth * 0.8, 160)), behavior: reduced() ? "auto" : "smooth" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.target !== e.currentTarget) return; // only when the row itself has focus, not a button inside a card
    if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
  };

  // Drag to scroll with a mouse (touch already scrolls natively). A drag does not also click the card under it.
  const onPointerDown = (e: PointerEvent<HTMLUListElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !track.current) return;
    cancelAnimationFrame(glide.current);
    drag.current = { x: e.clientX, left: track.current.scrollLeft, moved: false, lastX: e.clientX, lastT: e.timeStamp, v: 0 };
  };
  const onPointerMove = (e: PointerEvent<HTMLUListElement>) => {
    const d = drag.current; const el = track.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 6) return;
    if (!d.moved) { d.moved = true; el.style.scrollSnapType = "none"; el.style.scrollBehavior = "auto"; el.style.cursor = "grabbing"; }
    const dt = e.timeStamp - d.lastT;
    if (dt > 0) d.v = 0.7 * ((d.lastX - e.clientX) / dt) + 0.3 * d.v; // px per ms, smoothed
    d.lastX = e.clientX; d.lastT = e.timeStamp;
    el.scrollLeft = d.left - dx;
  };
  const endDrag = () => {
    const d = drag.current; const el = track.current;
    drag.current = null;
    if (!d?.moved || !el) return;
    el.style.cursor = "";
    // Swallow the click that follows the drag (and only that one).
    const swallow = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); };
    el.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => el.removeEventListener("click", swallow, true), 50);

    // Settle on the nearest card, then hand the row back to the browser's own snapping.
    const settle = () => {
      const s = step();
      const max = el.scrollWidth - el.clientWidth;
      const target = s ? Math.min(max, Math.max(0, Math.round(el.scrollLeft / s) * s)) : el.scrollLeft;
      el.style.scrollBehavior = "";
      el.scrollTo({ left: target, behavior: reduced() ? "auto" : "smooth" });
      window.setTimeout(() => { el.style.scrollSnapType = ""; }, reduced() ? 0 : 450);
    };
    if (reduced() || Math.abs(d.v) < 0.05) { settle(); return; }
    // Short glide: the release speed decays each frame.
    let v = d.v; let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(now - last, 32); last = now;
      el.scrollLeft += v * dt;
      v *= Math.pow(0.94, dt / 16);
      const max = el.scrollWidth - el.clientWidth;
      if (Math.abs(v) < 0.05 || el.scrollLeft <= 0 || el.scrollLeft >= max) { settle(); return; }
      glide.current = requestAnimationFrame(frame);
    };
    glide.current = requestAnimationFrame(frame);
  };

  // Fade the side(s) where more cards are waiting.
  const stop = "var(--carousel-fade)";
  const mask = state.overflow && (!state.atStart || !state.atEnd)
    ? `linear-gradient(to right, ${state.atStart ? "#000" : "transparent"}, #000 ${stop}, #000 calc(100% - ${stop}), ${state.atEnd ? "#000" : "transparent"})`
    : undefined;
  const arrow = "absolute z-[2] hidden -translate-y-1/2 lg:inline-flex [@media(pointer:coarse)]:hidden";
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="relative -mx-(--gutter) lg:mx-0">
        <ul
          ref={track}
          aria-label={label}
          aria-roledescription="carousel"
          tabIndex={state.overflow ? 0 : undefined}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
          style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
          className={cn(
            "carousel-track snap-x snap-mandatory scroll-px-(--gutter) items-stretch overflow-x-auto scroll-smooth px-(--gutter) [--carousel-fade:24px] lg:scroll-px-0 lg:px-0 lg:[--carousel-fade:56px]",
            wrapOnDesktop && "lg:flex-wrap lg:justify-center lg:overflow-visible",
            trackClassName,
          )}
        >
          {children}
        </ul>
        {state.overflow ? (
          <>
            <CarouselArrow direction="prev" label={label} disabled={state.atStart} onClick={() => move(-1)} style={{ top: arrowTop }} className={cn(arrow, "-left-14")} />
            <CarouselArrow direction="next" label={label} disabled={state.atEnd} onClick={() => move(1)} style={{ top: arrowTop }} className={cn(arrow, "-right-14")} />
          </>
        ) : null}
      </div>
      {/* Where you are in the row, on screens without arrows. */}
      {state.overflow ? (
        <div aria-hidden="true" className="mx-auto h-1 w-24 overflow-hidden rounded-full bg-line lg:hidden">
          <div className="h-full rounded-full bg-brand-green" style={{ width: `${Math.max(state.thumb * 100, 12)}%`, marginLeft: `${state.progress * (100 - Math.max(state.thumb * 100, 12))}%` }} />
        </div>
      ) : null}
    </div>
  );
}
