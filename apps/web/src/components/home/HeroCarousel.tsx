"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/**
 * The three hero slides. The photos are in public/hero, fetched from Unsplash by scripts/demo/venue-photos.mjs
 * (1600px WebP for the site, 2560px masters in media-originals/hero, photographers in public/hero/credits.json).
 *
 * IMPORTANT: these are stock photos. They do not show Caffino Grand's own dishes or premises; replace the three
 * files with the restaurant's photography before going live. The alt text describes each picture as what it is.
 */
export const HERO_SLIDES = [
  { src: "/hero/signature.webp", alt: "Grilled paneer tikka with peppers and onions on a hot sizzler plate", caption: "Our Signature Flavours", subtitle: "Freshly prepared, beautifully served." },
  { src: "/hero/cafe.webp", alt: "A warmly lit café interior with wooden tables and chairs by large windows", caption: "A Place to Gather", subtitle: "Good coffee, great conversations." },
  { src: "/hero/dining.webp", alt: "An Indian meal laid out for sharing: rice, curries, chutneys and flatbread", caption: "Made for Every Occasion", subtitle: "Discover the taste of Caffino Grand." },
] as const;
/** Time each slide stays before the next one fades in. */
export const HERO_INTERVAL_MS = 4500;

/**
 * Hero photo carousel: three slides that cross-fade, the visible one drifting slowly larger.
 *
 * - Advances by itself every 4.5 seconds. It waits while the pointer is over it, while anything inside it has
 *   keyboard focus, while the tab is in the background, and after the visitor presses Pause.
 * - Arrows, three dots (the current one gold) and a swipe on touch screens change slide by hand.
 * - Reduced motion: no automatic advance and no zoom or fade; the arrows and dots still work.
 * - All three photos share one box of fixed size (set by the parent), so nothing shifts while they load. The
 *   first is loaded with the page; the other two are loaded lazily.
 */
export function HeroCarousel({ className }: { className?: string }) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const count = HERO_SLIDES.length;
  const go = useCallback((to: number) => setIndex(((to % count) + count) % count), [count]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    const t = window.setTimeout(sync, 0);
    mq.addEventListener("change", sync);
    return () => { window.clearTimeout(t); mq.removeEventListener("change", sync); };
  }, []);

  // Automatic advance. Restarted on every slide change, so a slide chosen by hand gets its full time.
  const running = !reduced && !paused && !hovered && !focused;
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") setIndex((i) => (i + 1) % count); }, HERO_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [running, index, count]);

  // Swipe (touch and pen): a mostly horizontal drag of 40px or more changes slide; vertical scrolling is untouched.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => { if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY }; };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current; swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x; const dy = e.clientY - s.y;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
  };

  const arrow = "absolute top-1/2 z-[2] inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brand-green shadow-md transition-[background-color,color,opacity,scale] duration-200 hover:bg-brand-green hover:text-white active:scale-90 md:size-11";
  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Caffino Grand highlights"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { swipe.current = null; }}
      data-running={running || undefined}
      className={cn("group/hero relative isolate touch-pan-y overflow-hidden rounded-3xl hero-shadow bg-brand-green-soft select-none", className)}
    >
      {HERO_SLIDES.map((s, i) => {
        const active = i === index;
        return (
          <div key={s.src} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} aria-hidden={!active}
            className={cn("absolute inset-0 transition-opacity ease-(--ease-smooth) motion-reduce:transition-none", active ? "z-[1] opacity-100 duration-[900ms]" : "opacity-0 duration-[900ms]")}>
            <Image
              src={s.src}
              alt={s.alt}
              fill
              sizes="(min-width: 1280px) 600px, 100vw"
              priority={i === 0}
              loading={i === 0 ? undefined : "lazy"}
              draggable={false}
              // The visible photo drifts slowly larger; it settles back, unseen, after it has faded out.
              className={cn("object-cover motion-safe:transition-[scale] motion-safe:ease-linear", active ? "motion-safe:scale-[1.07] motion-safe:duration-[6000ms]" : "scale-100 motion-safe:delay-[900ms] motion-safe:duration-0")}
            />
            <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/70 via-black/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 px-5 pt-4 pb-11 text-white md:px-7 md:pb-12">
              <p className="font-display text-h4 font-semibold md:text-h3">{s.caption}</p>
              <p className="text-body-sm text-white/90 md:text-body">{s.subtitle}</p>
            </div>
          </div>
        );
      })}

      <button type="button" aria-label="Previous slide" onClick={() => go(index - 1)}
        className={cn(arrow, "left-3")}><ChevronLeftIcon size={20} /></button>
      <button type="button" aria-label="Next slide" onClick={() => go(index + 1)}
        className={cn(arrow, "right-3")}><ChevronRightIcon size={20} /></button>

      <div className="absolute inset-x-0 bottom-0 z-[2] flex items-center justify-between gap-3 px-5 pb-3 md:px-7 md:pb-4">
        <div role="group" aria-label="Choose a slide" className="flex items-center gap-1">
          {HERO_SLIDES.map((s, i) => (
            // 24px tap area around a small dot; the current one is a longer gold pill.
            <button key={s.src} type="button" aria-label={`Slide ${i + 1}: ${s.caption}`} aria-current={i === index ? "true" : undefined} onClick={() => go(i)}
              className="group/dot inline-flex h-6 items-center px-1">
              <span className={cn("block h-2 rounded-full transition-[width,background-color] duration-300 ease-(--ease-smooth)", i === index ? "w-6 bg-brand-gold" : "w-2 bg-white/70 group-hover/dot:bg-white")} />
            </button>
          ))}
        </div>
        {/* A way to stop the movement that does not depend on a mouse. Not offered when it never moves. */}
        {reduced ? null : (
          <button type="button" aria-pressed={paused} aria-label={paused ? "Play slideshow" : "Pause slideshow"} onClick={() => setPaused((p) => !p)}
            className="inline-flex size-7 items-center justify-center rounded-full bg-black/35 text-white transition-colors duration-200 hover:bg-black/55">
            {paused
              ? <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor" /></svg>
              : <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" fill="currentColor" /></svg>}
          </button>
        )}
      </div>
    </div>
  );
}
