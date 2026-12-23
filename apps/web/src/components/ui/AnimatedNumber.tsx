"use client";

import { useEffect, useRef, useState } from "react";

/** Count-up length: within the 250ms motion budget (globals.css). */
export const COUNT_UP_MS = 250;

const reducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A real figure that counts up from its previous value (0 at first) when it appears or changes, e.g. a KPI
 * card once live data is connected. Screen readers only ever get the final value: the moving digits are
 * aria-hidden. With reduced motion the final value shows at once. Never pass an invented figure.
 */
export function AnimatedNumber({ value, format = (n) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const from = useRef(shown);

  useEffect(() => {
    const start = from.current;
    if (reducedMotion() || start === value) {
      from.current = value;
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    const t0 = performance.now();
    let id = 0;
    const tick = () => {
      // Read the clock here: the frame timestamp's origin differs between environments.
      const p = Math.min(1, Math.max(0, (performance.now() - t0) / COUNT_UP_MS));
      const eased = 1 - (1 - p) ** 3; // ease-out
      setShown(start + (value - start) * eased);
      if (p < 1) id = requestAnimationFrame(tick);
      else from.current = value;
    };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); from.current = value; };
  }, [value]);

  return (
    <>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
