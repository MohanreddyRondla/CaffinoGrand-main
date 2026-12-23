"use client";

import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { ArrowRightIcon, MapPinIcon } from "@/components/ui/icons";
import { useRestaurant } from "@/hooks/useSiteData";
import { cn } from "@/lib/cn";
import { googleDirectionsUrl, googleMapsUrl, LOCALITY_VIEW, openStreetMapUrl, restaurantCoordinates, type Coordinates } from "@/lib/maps";
import { formatAddress } from "@/lib/restaurant";
import { SITE } from "@/lib/site";

const LeafletMap = lazy(() => import("./LeafletMap"));

type Status = "idle" | "loading" | "ready" | "failed";

/** Catches a failure to load or draw the map (e.g. the map code could not be downloaded). */
class MapBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

/**
 * Interactive map of the restaurant (Leaflet + OpenStreetMap), with its pin, name and address.
 *
 * - The position is the latitude / longitude the owner has published in the admin settings (read through
 *   `useRestaurant`, the same settings the rest of the site uses). It is never guessed: without published
 *   coordinates the map shows the town (Karimnagar) at a wider zoom with NO pin and no directions link, and a
 *   label says the exact location is coming soon.
 * - The map code and tiles are loaded only when the box comes within 300px of the screen, and only once.
 * - If the map cannot be loaded, the address stays on the page with a link to open the place in a maps app.
 *
 * Pass `latitude` / `longitude` to show a specific verified position instead of the published one.
 */
export function RestaurantLocationMap({ className, latitude, longitude, name: nameProp, address: addressProp }: {
  /** Size and shape of the map box, e.g. "h-[300px] rounded-2xl". */
  className?: string;
  latitude?: number | null;
  longitude?: number | null;
  name?: string;
  address?: string | null;
}) {
  const restaurant = useRestaurant();
  const position = restaurantCoordinates(latitude !== undefined || longitude !== undefined ? { latitude: latitude ?? null, longitude: longitude ?? null } : restaurant);
  const name = nameProp ?? restaurant?.name ?? SITE.name;
  const address = addressProp !== undefined ? addressProp : formatAddress(restaurant);
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [status, setStatus] = useState<Status>("idle");

  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    if (!("IntersectionObserver" in window)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no observer available: load straight away
      setNear(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); }
    }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  // Tiles that neither load nor fail (blocked, stalled) must not leave "Loading map…" on screen for ever.
  useEffect(() => {
    if (!near || status === "ready" || status === "failed") return;
    const t = window.setTimeout(() => setStatus((s) => (s === "ready" ? s : "failed")), 12_000);
    return () => window.clearTimeout(t);
  }, [near, status]);

  // "isolate": Leaflet's own layers (z-index up to 1000) stay inside this box, under the site header and bars.
  const shape = cn("relative isolate overflow-hidden bg-cream", className);

  // No published position: the town, without a pin.
  const view: Coordinates = position ?? LOCALITY_VIEW;
  const mapsLink = position ? googleMapsUrl(position) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(LOCALITY_VIEW.query)}`;

  if (status === "failed") {
    return (
      <div className={cn(shape, "flex flex-col items-center justify-center gap-3 border border-line p-6 text-center")} data-map-state="failed" role="group" aria-label={`${name} location`}>
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-brand-green-soft text-brand-green"><MapPinIcon size={24} /></span>
        <p className="text-body font-semibold text-ink">The map could not be loaded</p>
        <p className="max-w-sm text-body-sm text-ink-soft">{address ?? SITE.locality}</p>
        <a href={mapsLink} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "outline", size: "sm" })}>
          <span>Open in Google Maps</span><ArrowRightIcon size={16} /><span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    );
  }

  return (
    <div ref={box} className={shape} data-map-state={status === "ready" ? "ready" : "loading"} data-map-pin={position ? "true" : "false"} role="region" aria-label={position ? `Map showing ${name}` : `Map of ${SITE.locality}. The exact location of ${name} has not been published yet`}>
      {status !== "ready" ? (
        <div aria-hidden="true" className="absolute inset-0 z-[1] flex items-center justify-center bg-cream">
          <span className="flex flex-col items-center gap-2 text-brand-green">
            <MapPinIcon size={28} className="motion-safe:animate-pulse" />
            <span className="text-caption text-ink-soft">Loading map…</span>
          </span>
        </div>
      ) : null}
      {near ? (
        <MapBoundary onError={() => setStatus("failed")}>
          <Suspense fallback={null}>
            <LeafletMap position={view} pin={!!position} zoom={position ? undefined : LOCALITY_VIEW.zoom} name={name} address={address} onReady={() => setStatus("ready")} onFail={() => setStatus("failed")} />
          </Suspense>
        </MapBoundary>
      ) : null}
      {!position && status === "ready" ? (
        <p className="absolute top-3 left-1/2 z-[1000] flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-caption font-semibold text-ink shadow-md">
          <MapPinIcon size={14} className="shrink-0 text-brand-green" />{SITE.locality} · exact location coming soon
        </p>
      ) : null}
    </div>
  );
}

/**
 * Links that open the restaurant's published position elsewhere (new tab): directions and Google Maps, and
 * OpenStreetMap when `all` is set. Nothing is shown when no coordinates are published. These hand over to the
 * visitor's own maps app; the website itself does not navigate.
 */
export function LocationLinks({ all = false, className, position: positionProp }: { all?: boolean; className?: string; position?: Coordinates | null }) {
  const restaurant = useRestaurant();
  const position = positionProp !== undefined ? positionProp : restaurantCoordinates(restaurant);
  if (!position) return null;
  const links = [
    { href: googleDirectionsUrl(position), label: "Get Directions", variant: "primary" as const },
    ...(all ? [
      { href: googleMapsUrl(position), label: "Open in Google Maps", variant: "outline" as const },
      { href: openStreetMapUrl(position), label: "Open in OpenStreetMap", variant: "outline" as const },
    ] : []),
  ];
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      {links.map((l) => (
        <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: l.variant, className: "max-sm:w-full" })}>
          <span>{l.label}</span>
          <ArrowRightIcon size={20} className="transition-transform duration-200 group-hover/btn:translate-x-0.5 motion-reduce:transform-none" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ))}
    </div>
  );
}
