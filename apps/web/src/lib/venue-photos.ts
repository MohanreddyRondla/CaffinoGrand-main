/**
 * Venue photos used on the customer site (homepage banners, Party Hall page, About page).
 *
 * IMPORTANT: these are STOCK photos (Unsplash; credits in public/venue/credits.json, fetched by
 * scripts/demo/venue-photos.mjs). They do NOT show Caffino Grand's premises. While `representative` is true the
 * larger photos carry a small "Representative image" label, and the alt text describes the picture generically.
 * When the restaurant supplies its own photography, replace the two files and set `representative` to false.
 */
export const VENUE_PHOTOS = {
  table: { src: "/venue/table.webp", alt: "A restaurant dining room with set tables" },
  partyHall: { src: "/venue/party-hall.webp", alt: "An event room with tables set for a celebration" },
  representative: true,
} as const;
