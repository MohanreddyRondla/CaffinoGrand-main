/**
 * One shared IntersectionObserver for every scroll reveal on a page (components/ui/Reveal.tsx).
 *
 * `observeOnce` calls back the first time the element comes into view and then stops watching it, so a
 * reveal never replays when the visitor scrolls back up. The returned function stops watching early
 * (component unmount). The observer is created on first use and dropped when nothing is being watched.
 */
type Callback = () => void;

let observer: IntersectionObserver | null = null;
const callbacks = new Map<Element, Callback>();

function getObserver(): IntersectionObserver {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const cb = callbacks.get(entry.target);
        unobserve(entry.target);
        cb?.();
      }
    },
    // Start a little before the element is fully in view; the bottom margin keeps it from firing at the very edge.
    { rootMargin: "0px 0px -10% 0px", threshold: 0.15 },
  );
  return observer;
}

function unobserve(el: Element) {
  callbacks.delete(el);
  observer?.unobserve(el);
  if (callbacks.size === 0) {
    observer?.disconnect();
    observer = null;
  }
}

export function observeOnce(el: Element, onVisible: Callback): () => void {
  callbacks.set(el, onVisible);
  getObserver().observe(el);
  return () => unobserve(el);
}

/** True when scroll reveals should run: a browser with IntersectionObserver and no reduced-motion preference. */
export function revealsEnabled(): boolean {
  return typeof window !== "undefined" && "IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
