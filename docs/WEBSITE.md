# Customer website (Phase 5)

The public site and the customer account area, built on the Phase 4 component library ([FRONTEND.md](FRONTEND.md)) and Phase 3 authentication ([AUTH.md](AUTH.md)). Approved designs in `designs/` are the reference; they are never modified.

## Routes

| Route | Rendering | Data | Notes |
|---|---|---|---|
| `/` | Server, sections stream in `<Suspense>` | restaurant, categories, featured items, 1 published review | Hero, service strip, categories (only those with dishes; horizontal scroll below 1024px), promo cards, Special Picks (hidden when nothing is featured), testimonial (hidden without a published review), Visit Us (only configured facts) |
| `/menu` | Server data + client filters | categories, all listed items | Search (`?q=`, `?search=1` focuses it), Veg / Non-veg / Available now, sort, side nav (desktop) / chips (mobile), empty and no-match states |
| `/menu/[category]` | same | + category | Unknown slug: not-found page (`noindex`) |
| `/menu/item/[slug]` | Server data + client options | item detail (portions, add-ons, up to 4 related) | Exact paise maths; **Add to Cart** (Phase 6) while the restaurant accepts orders, otherwise disabled with an explanation; Open Graph per dish |
| `/about` | Server | – | No approved design; brand copy only, no invented history or facts |
| `/contact` | Server | restaurant | Address / phone / WhatsApp / hours / email shown only when set in settings; interactive Leaflet / OpenStreetMap map once coordinates are set in settings (no key needed); mobile action bar |
| `/privacy`, `/terms`, `/refund-policy` | Server | restaurant policies | Text from settings, otherwise "will be published soon" |
| `/book-a-table` | Client | table booking info + availability | Phase 7 table booking, see [TABLE-BOOKING.md](TABLE-BOOKING.md). "Opens soon" until the owner configures hours, tables and rules |
| `/bookings/[bookingNumber]` | Client, behind `SessionGate` | own booking | Booking Confirmed page; `noindex` |
| `/party-hall` | Server shell + client | party hall info + slot availability | Phase 8 enquiries, see [PARTY-HALL.md](PARTY-HALL.md). The unchanged "opens soon" page until hall capacity and a slot are configured; reads `?date=&guests=` from Book a Table |
| `/party-hall/enquiries/[enquiryNumber]` | Client, behind `SessionGate` | own enquiry | Enquiry Sent page with quotation and status; `noindex` |
| `/cart`, `/checkout`, `/orders/[orderNumber]` | Client | cart quote, ordering options, orders API | Phase 6 ordering, see [ORDERING.md](ORDERING.md); `noindex` |
| `/account` (+ `/profile`, `/addresses`, `/orders`, `/bookings`, `/settings`) | Client, behind `SessionGate` | `/api/v1/customers/me/**` | `noindex`; see below |
| `/robots.txt`, `/sitemap.xml`, `/opengraph-image` | Metadata routes | categories + items | Indexing is blocked until `NEXT_PUBLIC_SITE_URL` is a public domain |
| `not-found`, `error` | – | – | Branded 404 and error boundary with retry |

## Account area

- `app/account/layout.tsx` (server) renders `AccountFrame` (client): `SessionGate` loads `GET /api/v1/customers/me`.
  - 401 → `/login?next=<page>` (`expired=1&` added for `SESSION_EXPIRED`); after OTP login the customer returns to that page.
  - 403 → `/unauthorized`.
  - Network / 5xx → error card with **Try again** (never treated as "logged out").
- Each `page.tsx` is a small server file (title, `instant = false`) rendering a client view (`*View.tsx`). The pages render only after the browser confirms the session, so they are opted out of instant-navigation validation.
- Every request is scoped by the backend to the session's own customer profile; the frontend never sends a customer id.

| Page | API |
|---|---|
| Overview | profile (from the layout) |
| Profile | `PATCH /customers/me` (name, email, vehicle; phone read-only) |
| Addresses | `GET/POST /customers/me/addresses`, `DELETE /addresses/{id}`, `PUT /addresses/{id}/default` |
| Orders | `GET /customers/me/orders` (customer status wording: *Preparing* in amber) |
| Bookings | `GET /customers/me/bookings` (table bookings + party hall enquiries) |
| Settings | `GET/PUT /customers/me/notification-preferences` (3 channels × 3 categories; marketing off by default), logout |

## Public API used (added in Phase 5)

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/public/restaurant` | Name, address, phone, WhatsApp, email, coordinates, opening hours, ordering flags, policies (unset values are `null`) |
| `GET /api/v1/public/menu/categories` | Active categories with listed-item counts |
| `GET /api/v1/public/menu/items?category&q&diet&availableOnly&featured&sort` | Listed items (archived items and inactive categories excluded) |
| `GET /api/v1/public/menu/items/{slug}` | Item detail |
| `GET /api/v1/public/reviews?limit` | Published reviews only; author shown as "First L." |

Server fetchers (`lib/public-api.ts`) never throw; they return `{ ok, data }` or `{ ok: false, status, code }` so pages can show an error state.

## Restaurant facts: single source

Address, phone, WhatsApp, hours, email, policies and coordinates come **only** from the restaurant settings via the API. Nothing is hard-coded or read from env. Anything unset is hidden (or labelled "coming soon"); the only fixed fact shown is the locality "Karimnagar, Telangana" from the brief.

## Configuration

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Canonical origin for sitemap, robots and Open Graph. Unset/localhost: search engines are blocked |
| `NEXT_PUBLIC_MAP_TILE_URL`, `NEXT_PUBLIC_MAP_TILE_ATTRIBUTION` | Optional: a hosted map tile provider instead of OpenStreetMap's public tiles. (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is no longer used.) |
| `NEXT_PUBLIC_API_BASE_URL`, `API_INTERNAL_URL` | API location (browser / server) |

## Tests

| Command | Covers |
|---|---|
| `npm test` | Vitest: price maths, opening hours, status wording, SEO guard, `formatInr`, menu filtering / empty states, item pricing / disabled add, home sections (live, empty, hidden), header session state, image placeholder + load failure, every account page, protected redirect, session expiry, network failure + retry, API errors |
| `npm run test:e2e:website -- <api-log> [shots]` | Browser: homepage + all nav/footer links, menu filters/search, category, not-found, item pricing, content pages, mobile menu, protected redirect with `next`, OTP login return, addresses, profile, orders, bookings, settings persistence, HttpOnly cookie / empty web storage, expired session. Inserts clearly labelled "E2E Test" menu rows and deletes them afterwards (`e2e/fixtures.mjs`) |
| `npm run test:e2e:responsive -- [url] [shots]` | No horizontal overflow and no small touch targets on 17 pages at 360/390/768/1024/1440/1920 (102 checks); full-page captures at 390/768/1024/1440 |
| `npm run test:e2e:auth -- <api-log> [shots]` | Phase 3 OTP / logout / redirects regression |

## Known gaps (need business input or later phases)

- **Contact form**: no message-storage API or table exists; the page shows call / WhatsApp / directions instead. Needs a new table + endpoint.
- **Photos**: no dish, category, hero, interior or party-hall photos supplied; approved placeholders are shown. `FoodImage` loads absolute URLs unoptimised until a CDN host is allow-listed.
- **Not configured yet**: address, phone, WhatsApp, opening hours, email, coordinates, social links, policy texts, special offer, menu, Google Maps key, public domain.
- **Later phases**: favourites; dish photo galleries. (Table booking arrived in Phase 7.) (Cart, checkout and pickup ordering arrived in Phase 6; online payment in Phase 9.)
- Unknown menu slugs render the not-found page with `noindex` but HTTP 200, because Cache Components streams the shell before the lookup finishes.
