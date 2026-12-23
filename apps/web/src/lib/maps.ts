import type { RestaurantInfo } from "./types";

/**
 * Map configuration and links for the restaurant's location.
 *
 * The restaurant's position is never hard-coded: it is the latitude and longitude the owner publishes in
 * Admin → Settings → Business profile. Without them there is no pin and no coordinate link.
 *
 * Tiles: OpenStreetMap's public tile servers by default. They are a community-funded, best-effort
 * service with no guaranteed capacity (https://operations.osmfoundation.org/policies/tiles/): fine for
 * normal interactive use on a site of this size, not for heavy traffic. To move to a hosted tile
 * provider, set the two environment variables below; no component needs to change.
 */
export const MAP_TILES = {
  /** NEXT_PUBLIC_MAP_TILE_URL, e.g. a hosted provider's "{z}/{x}/{y}" URL (with its key, if it needs one). */
  url: process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  /** NEXT_PUBLIC_MAP_TILE_ATTRIBUTION: the credit the provider requires (HTML). */
  attribution: process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
  maxZoom: 19,
} as const;

/** Street-level view of one building and its surroundings. */
export const MAP_ZOOM = 16;

/**
 * The town the restaurant is in (SITE.locality): the centre of Karimnagar, a public fact about the town. It is
 * NOT the restaurant's position. Until the owner publishes the exact latitude and longitude, the map shows the
 * town at this wider zoom, with no pin and no directions link, and says the exact location is still to come.
 */
export const LOCALITY_VIEW = { latitude: 18.4386, longitude: 79.1288, zoom: 13, query: "Karimnagar, Telangana" } as const;

export type Coordinates = { latitude: number; longitude: number };

/** The published coordinates, or null when they are missing or not a real position on Earth. */
export function restaurantCoordinates(info: Pick<RestaurantInfo, "latitude" | "longitude"> | null | undefined): Coordinates | null {
  if (!info || info.latitude == null || info.longitude == null) return null;
  const latitude = Number(info.latitude);
  const longitude = Number(info.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

/** Opens Google Maps with directions to the pin (the visitor's own app or browser does the navigating). */
export function googleDirectionsUrl({ latitude, longitude }: Coordinates): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

/** Opens the pin in Google Maps. */
export function googleMapsUrl({ latitude, longitude }: Coordinates): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

/** Opens the pin in OpenStreetMap, with a marker, at the same zoom as the embedded map. */
export function openStreetMapUrl({ latitude, longitude }: Coordinates): string {
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=${MAP_ZOOM + 1}/${latitude}/${longitude}`;
}
