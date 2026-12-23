# Customer map integration: report

Date: 2026-11-16. Scope: customer-facing website. No backend API, database schema, authentication, ordering or
booking logic was changed.

## 1. The most important finding: no verified location exists yet

Before building, I inspected the project for the restaurant's address and coordinates.

| Item | What the project has |
|---|---|
| Latitude / longitude | **Not set** (published settings return `null` for both) |
| Street address | **Not set** (only city "Karimnagar" and state "Telangana") |
| Phone, WhatsApp, email | **Not set** |

So there are **no verified restaurant coordinates, and I did not invent any.** I also did not geocode "Karimnagar":
a city centre is not the restaurant, and a pin there would mislead customers.

The project already has the right place to enter them once: **Admin → Settings → Business profile → Latitude and
Longitude** (with the address and phone on the same form). The map reads those published settings, so:

- **Today, on the real site:** the map area shows a branded "Map location coming soon" panel, with no pin, no map
  tiles requested and no directions link. The Party Hall page shows no venue map.
- **As soon as coordinates are saved in the admin:** the interactive map, pin, popup and all directions links appear
  on all three pages. No code change or redeploy is needed.

**Action for the owner:** enter the verified latitude and longitude (for example, from the restaurant's own pin in a
maps app) in Admin → Settings → Business profile, and check the pin on the Contact page afterwards.

## 2. Mapping technology

| Part | Choice |
|---|---|
| Map library | Leaflet 1.9 |
| React binding | React Leaflet 5 (the project is Next.js 16 / React 19) |
| Map data and tiles | OpenStreetMap, `https://tile.openstreetmap.org/{z}/{x}/{y}.png` |
| Types | `@types/leaflet` (development only) |
| Paid or Google JavaScript APIs | None. The old Google Maps embed slot on the Contact page (which needed a Google key) was removed. |

Dependencies added: `leaflet`, `react-leaflet`, and `@types/leaflet` (dev). `npm audit` reports 7 moderate advisories,
all in the project's existing lint tooling; none is in the new packages.

## 3. Files

Created:
- `src/lib/maps.ts`: tile configuration, coordinate validation, link builders.
- `src/components/maps/RestaurantLocationMap.tsx`: the reusable component (`RestaurantLocationMap`, `LocationLinks`).
- `src/components/maps/LeafletMap.tsx`: the Leaflet map itself, loaded on demand.
- `src/components/maps/maps.test.tsx`: unit tests.
- `e2e/map-preview.mjs`: browser check and screenshots.

Modified:
- `src/components/home/HomeSections.tsx`: "Visit Caffino Grand" section.
- `src/app/contact/page.tsx`: map and location links.
- `src/app/party-hall/PartyHallView.tsx`: "Find the venue".
- `src/app/globals.css`: brand styling for the map.
- `package.json`, `package-lock.json`.

## 4. Where the map appears

| Page | What was added |
|---|---|
| **Home** | New section before the footer: heading "Visit Caffino Grand", "Find us in Karimnagar. We'd love to welcome you.", the map, the published location, hours and phone (each only if set), **Get Directions** and "Contact & visit". Cream background, rounded map, soft shadow. It replaces the former "Visit Us" card and its "photos coming soon" panel; a published review, when there is one, now sits below it. |
| **Contact** | The map is first and edge to edge on phones, the right-hand column on desktop. Below it: **Get Directions**, **Open in Google Maps**, **Open in OpenStreetMap**, then the address, phone, WhatsApp, hours and email cards (each only if set). One map instance at every width (previously the page drew two map slots and hid one). |
| **Party Hall** | "Find the venue": the same published restaurant location and a Get Directions button, after the enquiry form. Shown only when coordinates are published. |

## 5. Features of the map

- Draggable, with zoom buttons; pinch and double-click zoom. The mouse wheel scrolls the page, not the map.
- Custom Caffino Grand pin (forest green with a gold centre, drawn in SVG, no image request).
- Popup with the restaurant name and address.
- Attribution "© OpenStreetMap contributors", linked to `https://www.openstreetmap.org/copyright`.
- Loading state ("Loading map…") until the first tile arrives.
- Three fallback states: not published (branded panel); tiles or map code cannot be loaded (address and an "Open in
  Google Maps" link); tiles neither load nor fail within 12 seconds (same fallback).

## 6. Directions

All links open in a new tab with `rel="noopener noreferrer"` and are built from the published coordinates:

- Get Directions: `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG`
- Open in Google Maps: `https://www.google.com/maps/search/?api=1&query=LAT,LNG`
- Open in OpenStreetMap: `https://www.openstreetmap.org/?mlat=LAT&mlon=LNG#map=17/LAT/LNG`

They hand over to the visitor's own maps app. The website does not provide turn-by-turn navigation and does not claim
to. No geocoding or address autocomplete was added, and no customer information is sent to any map service.

## 7. Tile provider and its limits

- OpenStreetMap's public tile servers are community-funded and best-effort, with **no service guarantee**. Their
  policy allows normal interactive use by a site like this and forbids bulk downloading and prefetching:
  https://operations.osmfoundation.org/policies/tiles/
- What the site does to stay within it: tiles are requested only when a map is on (or within 300px of) the screen;
  only when the map stops moving; with a small buffer; browser caching headers are respected; nothing is prefetched.
- **If traffic grows**, switch to a hosted tile provider by setting two environment variables, with no code change:
  `NEXT_PUBLIC_MAP_TILE_URL` and `NEXT_PUBLIC_MAP_TILE_ATTRIBUTION`.
- The site's content security policy already allowed HTTPS images, so no policy change was needed.

## 8. Performance

- The Leaflet code is a separate chunk loaded only when a map box nears the screen; pages without a visible map pay
  nothing for it.
- One map per page; React Leaflet removes it on unmount; a ResizeObserver keeps it correct when its box changes size.
- Without published coordinates nothing is loaded at all.

## 9. Test results

| Check | Result |
|---|---|
| TypeScript, lint | clean |
| Unit tests | 364 pass (10 new for the map) |
| Production build | passes |
| All customer routes at 13 widths, 320–1920px (`e2e/site-shots.mjs --check`) | 16 checks, 0 problems |
| Map browser check (`e2e/map-preview.mjs`) | 9 checks, 0 problems |

The browser check has two parts, because the real settings have no coordinates:

1. **Real settings:** Home and Contact show no map, no pin, request no tiles and show no coordinate link; Party Hall
   shows no venue map.
2. **With a test pin:** the browser's copy of the published settings is given the coordinates of a public landmark
   (Charminar, Hyderabad), labelled "TEST PIN (not the restaurant)". This exists only inside the test browser; nothing
   is written to the database. With it, at 360, 390, 430, 768, 1024 and 1440px:
   - each page shows exactly one map and one pin, with the pin at the map centre (the supplied position);
   - zoom controls and the linked attribution are present, and tiles load;
   - on Home the map is not loaded until scrolled to;
   - phone maps are full width and 280–340px tall; no sideways overflow;
   - all links have the correct URLs, open safely in a new tab, and are 44px or taller;
   - at 390 and 1440px: the popup shows name and address, zooming in loads the next zoom level, dragging moves the
     map, and the mouse wheel still scrolls the page;
   - with tiles blocked, the fallback appears with the address and a link;
   - no console errors.

**What is not verified, and cannot be until coordinates are entered:** that the pin is on the actual restaurant.
The test proves the pin is drawn at whatever position is published; it says nothing about whether that position is
right. Please check it once after entering the coordinates.

## 10. Screenshots

`docs/design/screenshots/map-integration/`:

- `real-settings-no-coordinates-home-390.png`, `…-contact-390.png`: the site as it is today.
- `home-map-<width>.png`, `contact-map-<width>.png` (six widths), `party-hall-map-390.png` / `-1440.png`,
  `home-map-popup-390.png` / `-1440.png`, `contact-map-fallback-390.png`.

Every screenshot that shows a map shows the **test pin in Hyderabad, not the restaurant**; the popup says so.
