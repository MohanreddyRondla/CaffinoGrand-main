"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { BrandPlaceholder, type BrandPlaceholderTone } from "@/components/ui/BrandPlaceholder";
import { cn } from "@/lib/cn";
import { UtensilsIcon } from "@/components/ui/icons";

/**
 * Dish or category photo. Until real photos are supplied, a placeholder is shown (also when a photo
 * fails to load):
 * - default: a soft green tile with a cutlery icon and, when `placeholder` is not empty, a caption (dish and
 *   category cards; small thumbnails pass an empty caption and show the icon alone);
 * - `brand`: the branded monogram panel (BrandPlaceholder) for large hero / promo / gallery images,
 *   so pages without photos still look finished. Neither imitates real food photography.
 * Absolute URLs (e.g. a CDN chosen later) skip the optimizer, because no remote host is allow-listed
 * in next.config yet.
 */
export function FoodImage({ src, alt, placeholder = "Photo coming soon", sizes = "(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw", muted, className, priority, brand, zoom }: {
  src?: string | null;
  alt: string;
  placeholder?: string;
  sizes?: string;
  /** Faded look for unavailable items. */
  muted?: boolean;
  className?: string;
  priority?: boolean;
  /** Use the branded placeholder in this tone instead of the soft-green tile. */
  brand?: BrandPlaceholderTone;
  /** Photo grows slightly when the surrounding `group` is hovered (mouse only, not with reduced motion). */
  zoom?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = src && failed !== src ? src : null;
  // The photo fades in once it has loaded. A photo that finished loading before this code ran (cached, or
  // loaded before hydration) never fires onLoad, so it is checked once here and shown straight away.
  const [loaded, setLoaded] = useState<string | null>(null);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (show && img.current?.complete && img.current.naturalWidth > 0) setLoaded(show);
  }, [show]);
  const visible = loaded === show;
  return (
    <div
      className={cn("relative overflow-hidden", brand && !show ? "" : "bg-brand-green-soft", className)}
      // While a photo is loading: a soft shimmer instead of a flat block.
      style={show && !visible ? { backgroundImage: "linear-gradient(100deg, transparent 30%, rgb(255 255 255 / 0.55) 50%, transparent 70%)", backgroundSize: "200% 100%", animation: "shimmer 1.4s linear infinite" } : undefined}
    >
      {show ? (
        <Image ref={img} src={show} alt={alt} fill sizes={sizes} priority={priority} unoptimized={/^https?:\/\//.test(show)} onLoad={() => setLoaded(show)} onError={() => setFailed(show)}
          className={cn("image-fade object-cover", visible ? (muted ? "opacity-50" : "opacity-100") : "opacity-0", muted && "grayscale", // Timing comes from .image-fade (globals.css); the zoom is mouse-only and off with reduced motion.
            zoom && "motion-safe:[@media(pointer:fine)]:group-hover:scale-105")} />
      ) : brand ? (
        <BrandPlaceholder tone={brand} caption={placeholder} label={alt || undefined} className="h-full w-full" />
      ) : (
        <div {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })} className={cn("flex h-full w-full flex-col items-center justify-center gap-2 p-2 text-center", muted ? "bg-cream text-ink-soft" : "bg-linear-to-br from-brand-green-soft to-cream text-brand-green")}>
          <UtensilsIcon size={28} />
          {placeholder ? <span className="text-caption">{placeholder}</span> : null}
        </div>
      )}
    </div>
  );
}
