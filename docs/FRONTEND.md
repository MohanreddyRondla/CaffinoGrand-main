# Frontend (Phase 4 foundations + Phase 5 customer website)

The component library implements the approved Caffino Grand design system. Measured values are in [design/COMPONENT-SPECS.md](design/COMPONENT-SPECS.md) (taken from the design PDFs and HTML exports). Screenshots of every component state are in [design/screenshots/phase-4/](design/screenshots/phase-4/).

The customer website built on it (Phase 5) is summarised in [Phase 5: customer website](#phase-5-customer-website) below. The full route, account-area and API reference is in [WEBSITE.md](WEBSITE.md).

## Design tokens (`apps/web/src/app/globals.css`)

| Group | Tokens (Tailwind utility) |
|---|---|
| Brand colours | `brand-green` #3F7256, `brand-green-deep` #173A2A, `brand-green-700` #2B5A42, `brand-green-soft` #E4EEE8, `brand-gold` #FBD034, `brand-gold-hover` #E6B91A, `brand-gold-soft` #FEF5D2, `brand-gold-deep` #9A6A00 (gold text on light surfaces, 4.73:1 on white), `brand-green-soft-hover` #D3E3DA |
| Neutrals | `white`, `warm-white` #FFFDF8 (page), `cream` #F6F1E9, `line` #E5DFD4, `grey` #8A8F89 (decorative only: borders, icons, disabled), `muted` #676C66 (secondary text), `ink-soft` #555A55, `ink` #292D29 |
| Status / food | `success`, `warning`, `error`, `info` (+ `-bg` tints); text in status tones uses `success-ink` #287047 / `warning-ink` #8F5E0F; hovers `success-hover`, `error-hover`; `veg` #1E8E3E, `nonveg` #B3261E |
| Type | `font-display` (Playfair Display), `font-sans` (Inter); `text-display` 56, `h1` 44, `h2` 36, `h3` 28, `h4` 22, `body-lg` 18, `body` 16, `body-sm` 14, `label` 13 (+0.2px tracking), `caption` 12/1.4, `price` 20/1.2, `price-lg` 28/1.2; `money` utility (Inter 700, tabular figures); `eyebrow` utility (the design's overline style: 12/600, 2px tracking, uppercase; not named `overline`, which is a Tailwind text-decoration utility) |
| Radius | `rounded-sm` 4, `md` 8, `lg` 12, `xl` 16, `2xl` 24, `full` |
| Shadow | `shadow-sm` / `md` / `lg` = charcoal at 8% / 10% / 14% (exact Foundations values) |
| Breakpoints | `sm` 640, `md` 768 (tablet frame), `lg` 1024, `xl` 1280, `2xl` 1440 (desktop frame) |
| Layout | `container-page` utility: max 1440, gutter 16 (mobile) / 32 (tablet) / 120 (desktop) giving 1200 content; `--admin-sidebar-width` 248 |
| Z-index | `--z-sticky` 10, `--z-header` 40, `--z-fab` 45, `--z-drawer` 50, `--z-modal` 60, `--z-toast` 70, `--z-overlay` 80. Use `z-(--z-header)`, never ad-hoc numbers |
| Sizes | `h-btn-sm` 35, `h-chip` 33, `h-appbar` 57 |
| Focus | `--color-focus-ring` #173A2A (light surfaces), `--color-focus-ring-on-dark` #FBD034 (green surfaces) |

**Global rules**
- Light theme only.
- A visible 2px focus ring on every interactive element: deep green on light surfaces, gold on green surfaces. See [design/DESIGN-FOUNDATION.md](design/DESIGN-FOUNDATION.md).
- `prefers-reduced-motion` respected.
- Never white text on gold.

## Components (`apps/web/src/components`)

| Folder | Components |
|---|---|
| `ui/` | `Button` (primary, secondary, outline, outline-light, ghost, danger; md 48 / sm 35; loading, disabled, trailing arrow), `ButtonLink`, `IconButton` (md 44 / sm 36; ghost, outline, secondary, primary; light / dark), `Input` (label, hint, error, required, optional, prefix), `Textarea` (counter), `Select`, `Checkbox`, `RadioGroup` (plain / card), `Toggle` (switch), `Chip`, `Badge`, `CountBadge`, `StatusBadge`, `Modal`, `Drawer`, `ConfirmDialog`, `Dropdown` (menu button), `Tooltip`, `Toast` (`ToastProvider` + `useToast`), `Spinner`, `LoadingOverlay`, `Skeleton`, `EmptyState` (heading level), `Pagination`, `Alert` (info / success / warning / error), `BrandPlaceholder` (monogram panel: deep / green / cream), `Card` (surface: padding none / sm / md / lg, raised), `FormStep` (numbered step card with completion tick), `ReasonDialog` (confirmation with a required reason), `FormError` and `InfoBanner` (built on `Alert`), icons |
| `food/` | `FoodCard` (grid / row; unavailable; favourite), `FoodCardSkeleton`, `CategoryCard`, `FoodImage` (approved placeholder until photos exist), `PriceDisplay` (never shows a missing price as ₹0), `DietMarker`, `QuantitySelector` |
| `booking/` | `DatePicker` (date pills, arrow-key radio group), `TimeSlotPicker` (Available / Needs approval / Booked / Full + legend), `GuestSelector`, `BookingStatus` |
| `layout/` | `CustomerShell` (skip link, announcement, header, main, footer, WhatsApp), `AnnouncementBar`, `CustomerHeader` (desktop 88 / tablet 84 / mobile 80), `MobileAppBar`, `MobileMenuDrawer`, `CustomerFooter`, `WhatsAppButton`, `Breadcrumb`, `PageHeader`, `SectionHeading`, `PageContainer`, `MinimalHeader` (staff login) |
| `admin/` | `AdminFrame` (persistent frame mounted by `app/admin/layout.tsx`: session check on every navigation, shell skeleton on first load), `AdminShell` (skip link, sidebar + top bar; mobile app bar + drawer with every permitted section and the account / Log out), `AdminPage` (per-page permission check; puts the title, meta and store status into the frame), `ComingSoon` (placeholder sections), `AdminSidebar`, `AdminHeader`, `UserMenu`, `AdminDrawerAccount`, `StoreStatusBadge`, `StatCard`, `AdminPanel`, `DataTable` (table on desktop, cards on mobile; loading and empty states; row actions), `SearchFilter`, `StaffSessionProvider` / `useStaffSession` / `<Can permission>` |
| `auth/` | `AuthShell`, `CustomerLoginFlow`, `StaffLoginForm`, `PhoneField`, `OtpInput`, `ResendTimer`, `LogoutButton`, `SessionGate`, `SessionExpiredNotice`, `LegalNote` (Phase 3, now built on the shared components) |

**Other building blocks**
- **Supporting libraries:** `lib/cn`, `lib/format` (INR, dates and phones in en-IN / Asia/Kolkata), `lib/status` (labels and tones for every API status), `lib/site` (confirmed restaurant facts only), `lib/permissions` (admin nav ↔ permission).
- **Hook:** `hooks/useApiCall` / `useApiQuery`, which manage loading, error and data state.

**Permissions in the UI**
- `visibleAdminNav(permissions)` filters the sidebar. Kitchen staff see only **Orders**.
- `<Can permission="orders.reject">` hides actions. Kitchen staff see Accept / Mark ready / Hand over, but never Reject, Refund or availability toggles.
- The API enforces the same rules on every request.

## API client (`lib/api.ts`)

| Behaviour | Detail |
|---|---|
| Base URL | Browser: `NEXT_PUBLIC_API_BASE_URL` (same origin in production). Server: `API_INTERNAL_URL`. |
| Credentials | `credentials: "include"`. The HttpOnly `CG_SESSION` cookie; nothing in localStorage or sessionStorage. |
| CSRF | POST/PUT/PATCH/DELETE send `X-XSRF-TOKEN` from the `XSRF-TOKEN` cookie. If the cookie is missing, `GET /api/v1/auth/csrf` is called first. A `CSRF_INVALID` response is retried once with a fresh token. |
| Errors | `ApiError { status, code, message, fields, retryAfterSeconds }`. Network failures become `NETWORK_ERROR`; non-JSON responses become `HTTP_<status>`. |
| Session expiry | `SESSION_EXPIRED` dispatches `cg:session-expired`. `SessionExpiredNotice` then offers to log in again and return to the page. |
| Typed calls | `lib/auth.ts` (`customerAuth`, `staffAuth`); business modules add theirs in later phases. |

## Testing

| Command (in `apps/web`) | What it checks |
|---|---|
| `npm run typecheck` | Next route types plus `tsc --noEmit` |
| `npm run lint` | ESLint (Next config) |
| `npm test` | Vitest + Testing Library (78 tests since Phase 5): Phase 4 components (buttons, inputs, modal / confirm, toggle, chips, pagination, navigation, drawer, footer, food cards, booking pickers, permissions, API client, CSRF, session expiry, formatting, safe redirects) plus the Phase 5 website tests listed below |
| `npm run build` | Production build. The `/dev/*` routes are excluded from it (see below) |
| `npm run test:e2e:responsive -- [url] [shots]` | Headless browser at 360 / 390 / 768 / 1024 / 1440 / 1920 on 17 pages (102 checks). Fails on horizontal overflow; reports touch targets under 24px at phone widths (stretched card links count as the whole card). With `shots`, saves full-page captures at 390 / 768 / 1024 / 1440 |
| `npm run test:e2e:website -- <api-log> [shots]` | 17-step customer website regression in a real browser (see [WEBSITE.md](WEBSITE.md#tests)) |
| `npm run test:e2e:auth -- <api-log>` | 14-step customer login regression in a real browser. Needs the API with the `local` profile. |
| `npm run screenshots` | Regenerates `docs/design/screenshots/phase-4/` (needs `npm run dev`, because it uses `/dev/components`) |

Developer previews (`next dev` only):
- `/dev/components`: every component and state.
- `/dev/admin-shell?role=owner|manager|kitchen`: the admin frame as each role sees it.
- They live in `src/app/dev/**/*.dev.tsx`. `next.config.ts` adds the `dev.tsx` page extension only in the development-server phase, so `next build` never compiles these routes or ships their client code: in production they are plain 404s. `src/app/dev/layout.dev.tsx` also calls `notFound()` in production as a second guard.

## Notes on the designs

**Inconsistencies inside the designs** (flagged by the spec extraction):
1. **"Preparing" colour.** It is amber on the customer order tracker but blue in the admin. The library uses one vocabulary (`lib/status.ts`): blue in admin. **Please confirm the customer tracker colour.**
2. **Slot legend vs slot pill.** The slot legend's "Needs approval" swatch (#FDF1DC) and "Full" label differ from the slot pill (#FEF5D2, "Booked"). The pill colours are used in both places, and the legend says "Booked / Full".
3. **Home desktop row widths.** On Home desktop, 4 special-pick cards (1256px) and 7 category cards (1216px) are wider than the 1200px content area. The grid fits the cards to the container, and the category row scrolls horizontally on smaller screens.

**Not designed, so built from the existing tokens and flagged for review:**
- modal, confirm dialog and backdrop
- dropdown / user menu
- tooltip
- textarea (the designs use 48px inputs for multi-line fields)
- hover states
- loading spinner and skeletons
- pagination and table sorting
- the warning toast
- the paused-orders badge
- the account page
- the staff login screen

## Phase 5: customer website

Full reference: [WEBSITE.md](WEBSITE.md). Final screenshots: [design/screenshots/phase-5/](design/screenshots/phase-5/). Verified 2026-11-11 against the production (standalone) build.

### Completed pages and routes

| Route | Status |
|---|---|
| `/` | Hero, service strip, live categories, promo cards, Special Picks (featured items), testimonial (published reviews only), Visit Us (configured facts only) |
| `/menu`, `/menu/[category]` | Live menu: search, Veg / Non-veg / Available now, sort, category nav, empty and no-match states |
| `/menu/item/[slug]` | Item detail: portions, add-ons, exact paise pricing, cooking note, related dishes. **Add to Cart is disabled until Phase 6**, with an explanation |
| `/about`, `/contact` | Brand copy; contact shows only the facts set in restaurant settings |
| `/privacy`, `/terms`, `/refund-policy` | Policy text from settings, otherwise "will be published soon" |
| `/book-a-table`, `/party-hall`, `/cart` | "Coming soon" pages (Phases 6–7) |
| `/login`, `/account` (+ `profile`, `addresses`, `orders`, `bookings`, `settings`) | OTP login with return-to-page; account area behind the session gate |
| `robots.txt`, `sitemap.xml`, `opengraph-image`, 404, error | SEO and error routes. Indexing is blocked until `NEXT_PUBLIC_SITE_URL` is a public domain |
| `/dev/*` | **Not in production builds** (404; no code shipped) |

### APIs used

- **Public:** `GET /api/v1/public/restaurant`, `/public/menu/categories`, `/public/menu/items`, `/public/menu/items/{slug}`, `/public/reviews`.
- **Customer (session):** `GET/PATCH /customers/me`, addresses CRUD + default, `GET /customers/me/orders`, `GET /customers/me/bookings`, `GET/PUT /customers/me/notification-preferences`.
- **Auth (Phase 3):** OTP request/verify, logout, CSRF.

### Responsive behaviour against the designs

The approved frames are 1440 (desktop), 768 (tablet, Home only) and 390 (mobile); exported references are in `design/screenshots/phase-5/design-reference/`. There is no 1024 frame: between 1024 and 1279px the hero, service strip, promo cards, menu toolbar and contact grid use the tablet composition, because the 1440 layouts need the 1200px content width. The desktop composition applies from 1280px.

Fixes made during final verification:
- Tailwind's built-in `overline` utility drew a line over every eyebrow label; the design-system utility was renamed to `eyebrow`. The Phase 4 screenshots of the admin sidebar predate this fix.
- Item-detail legends sat on the card border on mobile.
- The section heading gap was 16px below 640px, so "Explore Our Menu" stays on one line at 390px.
- The tablet footer now wraps column by column, as designed.
- The desktop price uses lining figures.
- At 1024px, the hero, service strip and promo cards were cramped, and the sort control was clipped.
- `/dev/*` code was shipped in production chunks.

### Final test results (2026-11-11)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass (0 errors) |
| `npm run lint` | Pass (0 problems) |
| `npm test` (Vitest) | 78 / 78 passed (10 files) |
| `npm run build` | Pass; no `/dev` routes or dev chunks in the output |
| Backend `./mvnw test` | 97 / 97 passed (0 failures, 0 errors, 0 skipped). No backend code changed afterwards |
| `test:e2e:responsive` (production build) | 102 / 102: 17 pages × 6 widths, no overflow, no small touch targets |
| `test:e2e:website` (production build) | 17 / 17 checks passed |

### Known limitations

- **No dish, category, hero or venue photos supplied.** Placeholders are shown.
- **Restaurant facts not configured yet.** This covers address, phone, WhatsApp, hours, email, coordinates, social links, policies, offer text, menu, Maps key and public domain. The matching UI stays hidden or says "coming soon".
- **No contact form.** There is no message API or table yet.
- **Cart, checkout, ordering, payments, table and party-hall booking, favourites:** Phase 6 onwards. Add buttons read "View details", and Add to Cart is disabled.
- **Unknown menu slugs** render the not-found page (`noindex`) with HTTP 200, because Cache Components streams the shell before the lookup.
- **Mobile menu app bar** omits the design's search icon, because the search field sits directly below it.
- **Backend log warning** HV000271: `@Valid` on a `List` parameter in `CustomerProfileController#updatePreferences` is deprecated. It is a warning only, and it is left for Phase 6.
- **`next start` warns with `output: "standalone"`.** Run production as `node .next/standalone/server.js`, with `.next/static` and `public/` copied in, as the Dockerfile does.

## Phase 6: ordering

Cart, checkout, order tracking and the admin orders board are documented in [ORDERING.md](ORDERING.md). These frontend pieces were added:
- **Cart state:** `lib/cart.ts` (store + `useCart` / `useCartCount` / `useHydrated`).
- **Ordering API and live updates:** `lib/orders.ts` and `lib/realtime.ts`.
- **Shared components:** `components/cart/*` (Add to Cart, cart sync, orderable food card) and `components/orders/*` (`MethodCards`, `ChargesList`, `CouponField`, `useQuote`).
- **Pages:** `app/cart`, `app/checkout`, `app/orders/[orderNumber]`, `app/admin/orders`.
- **Test helper:** `test/render.tsx` (`renderWithProviders`).

**Layout rule learned in Phase 6.** `cn()` only joins classes. Never put `hidden md:inline-flex` on a component whose base classes already set a display value (e.g. `Button`, the header icon links): both apply, and CSS order decides. Instead, wrap the component in a `<div className="hidden md:block">`.

## Phase 7: table booking

Table booking is documented in [TABLE-BOOKING.md](TABLE-BOOKING.md). These frontend pieces were added:
- **Booking API client:** `lib/bookings.ts`. It covers the public, customer and staff calls, plus `describeSeating` and `bookingIcs` (calendar file).
- **Pages:**
  - `app/book-a-table`: date → guests → time → seating → details, with the summary card and a mobile bottom bar;
  - `app/bookings/[bookingNumber]`: the Booking Confirmed page;
  - `app/admin/bookings`: `BookingsBoard`, `NewBookingDrawer` and `SetupDrawer`.
- **Reused components:** `components/booking/*` (`DatePicker`, `GuestSelector`, `TimeSlotPicker`).
- **Account:** `/account/bookings` rows link to each booking.
- **Login draft:** a signed-out visitor's choices survive the OTP login through `sessionStorage` (`cg-booking-draft`, removed once read).
- **Tests:** `components/booking/table-booking.test.tsx` (8), `e2e/booking.mjs` (13 checks), and the responsive suite now measures the open booking form.

## Phase 8: party hall enquiries

Party hall enquiries are documented in [PARTY-HALL.md](PARTY-HALL.md). These frontend pieces were added:
- **API client:** `lib/party-hall.ts`. It covers the public, customer and staff calls, a shared `useHallInfo` hook, and these helpers:
  - `estimateFor` (exact paise);
  - `suggestedAdvance`;
  - `waLink` (click-to-chat).
- **Pages:**
  - `app/party-hall`: `PartyHallGate` shows the unchanged "opens soon" page until enquiries open; `PartyHallView` is the open page;
  - `app/party-hall/enquiries/[enquiryNumber]`: the Enquiry Sent page with quotation and status;
  - `app/admin/party-hall`: `EnquiriesBoard`, `EnquiryPanel` and `HallSetupDrawer`.
- **Theme:** `bg-gold-soft` and `bg-green-soft` now exist as aliases of the brand soft colours. They were silently missing since Phase 4. (Phase 9.5 Step 1 removed the aliases again and moved every use to the canonical `bg-brand-gold-soft` / `bg-brand-green-soft`.)
- **Tests:**
  - `components/booking/party-hall.test.tsx` (8);
  - `e2e/party-hall.mjs` (12 checks);
  - the responsive suite measures the open Party Hall form.

## Phase 9: online payments (Razorpay Test Mode)

- `lib/payments.ts`: customer and staff payment APIs, `loadRazorpay()` (only `https://checkout.razorpay.com/v1/checkout.js`, loaded on demand) and `openCheckout()` (public key id only; wallets, EMI and pay-later hidden unless allowed).
- Checkout: "Pay online" becomes selectable when the API reports online payment available; the note says "Test mode". Placing an online order goes to `/orders/{n}?pay=1`, which opens Checkout.
- `components/orders/OnlinePaymentPanel.tsx` on order tracking: pay / retry before the deadline, "confirming" while Razorpay finishes, paid, not paid (expired) and refund lines. Nothing shows as paid until the API confirms it with Razorpay.
- `components/booking/HallPaymentSection.tsx` on the enquiry page: pay advance / balance online and the received payments.
- Admin → **Payments** (`/admin/payments`, `payments.view`): reconciliation summary with "Check now", filters (purpose, status, method, dates), list, and a side panel / drawer with the payment trail, refunds, webhooks, "Re-check with Razorpay" and **Refund** (`payments.refund`: amount, required reason, one Idempotency-Key per dialog). This section is an addition to the approved designs (the sidebar gains "Payments" after "Party hall"); it reuses the existing admin components.
- Admin party hall panel: online payments show "View payment" (refunds happen in Payments) instead of Void.
- Tests: `components/orders/payments.test.tsx`; browser test `e2e/payments.mjs` with `e2e/fake-razorpay.mjs` (fake Razorpay API + fake Checkout served by request interception). Screenshots: `docs/design/screenshots/phase-9/`.


## Phase 9.5 Step 2: shared components and admin shell

Planning and status: [PREMIUM-UI-UX-AUDIT.md](PREMIUM-UI-UX-AUDIT.md); full report: [PREMIUM-UI-UX-STEP-2-REPORT.md](PREMIUM-UI-UX-STEP-2-REPORT.md). No API, data, permission or workflow changed.

**Admin frame**
- `app/admin/layout.tsx` mounts `AdminFrame` once for every `/admin/*` page except `/admin/login`. The sidebar and top bar stay on screen while staff move between sections; the first load shows a shell-shaped skeleton instead of a bare "Loading…".
- The staff session is still checked with `GET /auth/staff/me` on every navigation (401 → `/admin/login?next=…`, network error → retry). `AdminPage` still checks its `requires` permission (missing → `/unauthorized`) and portals its title, meta line and store status into the frame. The API checks every request as before.
- Mobile drawer: every permitted section (Party hall and Payments included), closes on navigation, Esc and the close button, locks page scrolling, returns focus to the menu button; signed-in name, role and Log out at the bottom.
- Skip link ("Skip to content") as the first Tab stop. Top-bar title in Inter 28/600 (admin typography). The inactive notification bell is no longer shown. Content width capped at `--admin-content-max` (1600).
- `/admin/menu`, `/admin/customers`, `/admin/reports`, `/admin/settings`: admin "Coming soon" pages (`ComingSoon`), with the same permissions as the sidebar items. Any other unknown `/admin/…` address shows `app/admin/not-found.tsx` inside the frame (via `app/admin/[...rest]`).

**Shared components**
- `Button`: pressed state, spec disabled styles for every variant, no per-variant focus classes (the global ring applies). `IconButton`: sizes and variants.
- `Modal` / `Drawer`: one 40px close button; the page scroll lock is counted, so a modal over a drawer keeps the page locked; focus returns to the opener; the Drawer description is its accessible description; Esc cannot close a dialog that is busy.
- `ConfirmDialog`: a double click on Confirm calls `onConfirm` once.
- `Toast`: errors stay until dismissed; success / info stay 6 s and pause while hovered or focused; 32px dismiss button.
- `Dropdown`: Home / End keys, 44px items; choosing an item returns focus to the menu button.
- `Tooltip`: describes its trigger (`aria-describedby`), Esc hides it (WCAG 1.4.13).
- `Chip`: hover, pressed and disabled states. `RadioGroup` cards and `Input` / `Textarea` / `Select`: focus shows a 2px green edge without a layout shift.
- `Badge`: round 6px dot (spec). `StatCard` value in Inter. `DataTable` and `StatCard` use `Skeleton`.
- New `Alert` and `Card`; `FormError` and `InfoBanner` now use `Alert` (ink text on the tint, tone icon).
- The four admin boards' status chip rows are `role="group"` (they were invalid `tablist`s).

**Tests**
- Vitest: `components/ui/shared.test.tsx` (19) and `components/admin/admin-shell.test.tsx` (18) in addition to the existing suites.
- Browser: `e2e/admin-shell.mjs` (28 checks: persistent shell, sidebar and drawer per role, placeholders, admin not-found, kitchen → /unauthorized, skip link, focus rings, dialog and drawer keyboard behaviour, no overflow at 390 / 768 / 1024 / 1440). Screenshots: `docs/design/screenshots/phase-9.5-step-2/`.


## Phase 9.5 Step 3: customer website

Report: [PREMIUM-UI-UX-STEP-3-REPORT.md](PREMIUM-UI-UX-STEP-3-REPORT.md). No API, business rule, price, cart, coupon, tax, checkout validation, payment or status-transition change.

- **Customer status wording** (`lib/status.ts`): `CUSTOMER_ORDER_STATUS`, `CUSTOMER_TABLE_BOOKING_STATUS`, `CUSTOMER_PARTY_HALL_STATUS` via `statusInfo(kind, status, "customer")` / `<StatusBadge audience="customer">`. Used by order tracking, account orders and bookings, the booking and enquiry pages and `BookingStatus`. Customers see e.g. "Awaiting confirmation", "Enquiry received", "Quotation sent", "Closed", "Declined"; staff wording ("Approval", "Lost"…) is unchanged in the admin.
- **Safe areas and sticky bars:** `viewport-fit=cover` (app/layout.tsx); body and dialogs pad by the side insets; mobile sticky action bars use `pb-safe-bar` and carry `data-sticky-actions`, which moves the WhatsApp button (`data-whatsapp-fab`) above them below 768px (globals.css).
- **Menu:** cart link with count in the mobile app bar (`AppBarCartLink`); "Any diet" chip; sort on every width; result count announced instead of the whole list; sticky desktop category list; card hover lift; unavailable dishes link with an outline button; "Added" state after Add to Cart.
- **Item detail:** the mobile sticky bar shows why a dish cannot be added (no active stepper next to a disabled button); cart count on the photo's cart button; price in Inter.
- **Cart / checkout:** money in Inter tabular (`money` utility); unique coupon field ids (`useId`); "Clear cart" asks first; 44px remove targets; checkout notices use `Alert`; step subtitles on mobile; the closed reason sits next to Place Order; mobile "Your order" lists the items and the coupon field; after a failed Place Order the first problem is scrolled into view and focused.
- **Order tracking:** hero tone follows the state (amber while payment is outstanding, "Payment didn't go through" after a failure); payment reassurance as a warning `Alert`, not error red; the pickup code comes first when the order is ready; a reached "Ready" step shows as done; "Arrival noted · time" is a success chip and the "enabled when ready" hint disappears once it no longer applies.
- **Account:** "Pay now" for orders waiting for online payment (opens the existing pay flow); whole booking / enquiry cards are links; `SessionGate` shows a skeleton instead of "Loading…".
- **Placeholders:** `BrandPlaceholder` (gold monogram on deep green / green 700 / cream, faint line texture, honest caption) for the home hero and promo cards, Visit Us (no review), About, Party Hall gallery and the Contact map. `FoodImage` takes `brand` to use it. `CountBadge` is hidden at 0.
- **Supporting pages:** policy text rendered as paragraphs with a contact link in the empty state; `/unauthorized` wording for everyone with an h1 and a secondary staff link; the error boundary keeps the site header and footer on customer pages.
- **Booking:** step subtitles on mobile; seating chips are a toggle-button group; time slots follow the radio pattern (one Tab stop, arrows / Home / End skip full slots).
- **Tests:** `components/customer-refinements.test.tsx` (11); `components/menu/menu.test.tsx` item tests now also check the accessible description and the mobile bar. Screenshots: `docs/design/screenshots/phase-9.5-step-3/`.


## Phase 9.5 Step 4: ordering and checkout

Report: [PREMIUM-UI-UX-STEP-4-REPORT.md](PREMIUM-UI-UX-STEP-4-REPORT.md). Presentation only: no change to cart or price calculation, coupons, tax, validation rules, order creation, payment verification or the API.

- **Quantity stepper** (`QuantitySelector`): same 32 / 24px buttons, each with an invisible 44×44 touch area (`::after`), pressed state.
- **Option cards** (`MethodCards`: pickup method, payment, mobile pickup time): selected state uses an inset ring, so the card does not change size; pressed state.
- **Checkout:** each step's number turns into a tick when the step is complete (screen readers hear "(complete)"); the verified mobile number is a read-only row with a "Verified" badge; the pickup-time error is linked to its options (`aria-describedby`) and included in "focus the first problem" (which now also works where `scrollIntoView` is missing).
- **Payment failure wording** (`customerFailureReason` in `OnlinePaymentPanel`): Razorpay's reason is shown only when it reads as plain language; anything technical (codes, ids, JSON, URLs, very long text) becomes "The payment was not completed." Staff still see the full detail in Admin → Payments.
- **Tracking:** the order number is shown in the hero on phones too.
- **Cart:** loading state uses the shared `Skeleton`.
- **Tests:** `components/orders/checkout-refinements.test.tsx` (7). Screenshots: `docs/design/screenshots/phase-9.5-step-4/`.


## Phase 9.5 Step 5: table booking and party hall

Report: [PREMIUM-UI-UX-STEP-5-REPORT.md](PREMIUM-UI-UX-STEP-5-REPORT.md). Presentation only: availability, slots, capacity, approval rules, enquiry and quotation workflows, advances and payments are unchanged.

- **Shared:** `ui/FormStep` (checkout, booking and party hall now share one step card: the number becomes a tick when complete, screen readers hear "(complete)"); `auth/VerifiedPhone` (verified number as text with a "Verified" badge, or how it will be verified); `lib/focus.focusFirstProblem(root)` (scroll to and focus the first `aria-invalid` field or `data-form-problem` message).
- **Customer booking wording:** PENDING_APPROVAL "Pending review", NO_SHOW "Not attended" (staff wording unchanged).
- **Book a Table:** step ticks; verified number; full / booked slots struck through and disabled; the time-slot error is the group's description (`TimeSlotPicker` `describedBy` / `invalid`) and is focused after a failed confirm; the summary bar stays visible up to 1024px (`data-sticky-actions="lg"`, with the WhatsApp button lifted above it in that range too); skeletons and `Alert`.
- **Booking confirmation:** "Booking reference #n" first in the details; without a restaurant phone, a link to Contact.
- **Party Hall form:** step ticks (the first step says it is an enquiry, not a booking); verified number; event types are a toggle-button group; failed sends focus the first problem; estimate in Inter.
- **Enquiry page:** the quotation card shows "Quotation total", "Advance needed to confirm", "Paid so far" and — only when the API offers an online payment — "Advance / Balance due now" with the API's amount (nothing is calculated in the browser), plus "Not confirmed yet" / "Booking confirmed" (only CONFIRMED or COMPLETED count as confirmed). "Back to Home" is secondary whenever a payment or WhatsApp action is offered.
- **Browser tests and data safety:** `e2e/fixtures.mjs` refuses to run unless `E2E_DB` names an isolated test database (never the business database `caffino_grand`); the API under test must use the same one (`POSTGRES_DB`). To run the suites: create the database (`CREATE DATABASE caffino_grand_e2e OWNER caffino` in the Postgres container), start the API with `POSTGRES_DB=caffino_grand_e2e` and the fake Razorpay settings (docs/PAYMENTS.md), run each suite with `E2E_DB=caffino_grand_e2e`, then drop the database.
- **Tests:** `components/booking/booking-hall-refinements.test.tsx` (10). Screenshots: `docs/design/screenshots/phase-9.5-step-5/`.


## Phase 9.5 Step 6: admin screens

Report: [PREMIUM-UI-UX-STEP-6-REPORT.md](PREMIUM-UI-UX-STEP-6-REPORT.md). Presentation only: no API, permission, workflow, payment or refund change; no new figures.

- **Shared:** `ui/ReasonDialog` (reject order, decline / cancel booking, mark enquiry lost, cancel hall booking, void payment): reason required with a linked error, empty each time it opens, busy-locked, specific confirm label. `DataTable` `isSelected` highlights the row whose detail is open. `StatCard` "—" is announced as "Not available".
- **Overview:** an info alert says the dashboard figures are not connected yet; cards say "Not connected yet"; each panel links to the screen where the work is done (Orders, Table bookings, Party hall — only those the staff member may open). No numbers, no new API calls.
- **Orders board:** Pause asks first (Resume does not); column titles in Inter; totals in Inter; picked-up cards drop the arrival note; the order drawer's error has a retry; reject uses ReasonDialog.
- **Table bookings:** columns Time, Guest, Guests (design order); the guest column keeps a usable width; special requests shown as a highlighted note; Complete and No-show ask first; decline / cancel use ReasonDialog; smaller walk-in button.
- **Party hall:** one vocabulary ("Quotation sent" in chip and badge; "New" amber as for orders); selected row highlighted; setup button in the "not open yet" banner; the side panel scrolls on its own; one filled "next step" action, closing actions below a divider; no duplicate heading in the drawer; quotation figures tabular.
- **Payments:** failed refunds explained in plain words with Razorpay's detail in a "Technical details" disclosure; webhook deliveries collapsed; refund reason labelled; "Needs check" badge; a check that finds issues is reported as information, not an error; Method / Created hidden while the side panel is open; selected row highlighted; ?payment= cleared on close; refund dialog cannot be dismissed while sending; loading and error states.
- **Tests:** `components/admin/admin-refinements.test.tsx` (9). E2E selector updates: booking (confirm "Complete booking"), party hall ("Mark as lost" button).

## Phase 9.5 Step 7: kitchen board

Report: [PREMIUM-UI-UX-STEP-7-REPORT.md](PREMIUM-UI-UX-STEP-7-REPORT.md). Presentation only: same API calls, statuses, transitions and permission checks.

- **Order card:** order number in Inter 22/700 (a 44px button that opens the order) with the status badge (Accepted and Preparing told apart); "Placed 9:38 PM · 8 min ago" (age from `placedAt`, refreshed every 30 s, neutral colour; "Ready by" only when the order has that time); items at 18px with bold quantities and a divider per item; "+ n more items" when the board preview does not list everything; pickup and payment badges with the total right-aligned; 48px actions, side by side only when the card is wide enough (container query). A 4px left edge marks the state: New amber, Preparing blue, Ready green.
- **Layout:** three active columns side by side from 768px (Picked up as a row below), four from 1280px; each active column scrolls on its own. Phone: 44px column tabs with counts (`Chip size="lg"`).
- **States:** skeletons with `aria-busy`; a polite status line ("1 new, 2 preparing, 1 ready" / "Loading orders"); per-column empty text; a warning with "Try again" when a refresh fails while older orders are shown.
- **Drawer / dialogs:** item notes and the kitchen note on a gold note background; the pickup-code field is focused when the hand-over dialog opens and uses Inter digits.
- **Shared:** `Chip` gains `size="lg"` (44px). No new primitives.
- **Tests:** `app/admin/orders/kitchen-board.test.tsx` (7). Browser: `e2e/kitchen.mjs` (15 checks, isolated DB only); `e2e/responsive.mjs` now also measures `/admin/orders`.

## Phase 9.5 Step 8: responsive and accessibility

Report: [PREMIUM-UI-UX-STEP-8-REPORT.md](PREMIUM-UI-UX-STEP-8-REPORT.md). Quality only: no feature, workflow, API or permission change.

- **Sweep:** `e2e/a11y-sweep.mjs` (isolated DB only) visits every route as guest, customer, manager and kitchen staff at 360/375/390/430/768/1024/1280/1440/1920 px. It checks page overflow, runs axe-core (WCAG 2.0/2.1/2.2 A + AA, incl. contrast and target size), checks dialogs and drawers (fit, focus inside, Tab stays inside, Escape, focus return), forms (errors linked, first error focused, values kept) and reduced motion. `--quick` runs 390 and 1440 only.
- **Names (WCAG 2.5.3):** food-card buttons "Add to Cart: <dish>" / "Added: …" / "Unavailable: …"; header account link "<name>, my account"; the admin account button draws its initials with CSS so its name "Account menu for <name>" contains its visible text.
- **Targets:** `Button size="sm"` and `Chip` keep their 35/33px look; an invisible `::before` gives a 44px tap area. `Chip size="lg"` is 44px visibly (kitchen).
- **Forms:** after a failed submit, focus moves to the first problem (`lib/focus.ts`) in addresses, profile, walk-in booking, booking setup, refund, hall setup and quotation / payment dialogs. Staff sign-in uses the shared `Input` (labels, required, linked errors); a rejected sign-in is announced and linked to the password field. `Input` passes an outside `aria-describedby` through when it has no error or hint of its own.
- **Drawers:** the drawer body becomes a focusable, labelled region only when it scrolls and contains nothing focusable (e.g. the read-only hall setup for managers).
- **Markup:** description lists hold only `<dt>`/`<dd>` groups (order tracking, party hall facts); unavailable-dish placeholders keep readable text (photos fade instead).
- **Layout:** the signed-in customer header shows the account name from 1280px (it overflowed by 11px at 1024px).

## Phase 9.5 Step 9: motion and interaction states

Report: [PREMIUM-UI-UX-STEP-9-REPORT.md](PREMIUM-UI-UX-STEP-9-REPORT.md). Presentation only: no feature, workflow, API or permission change.

- **Tokens (`globals.css`):** `--ease-enter` (ease-out) and `--ease-exit` (ease-in); `animate-toast-in`, `animate-menu-in`, `animate-badge-bump`. Durations: 150ms feedback and exits, 200ms entrances, 250ms maximum (unit-tested).
- **Dialogs and drawers:** `Modal` and `Drawer` set `data-motion` (`modal`, `drawer-right`, `drawer-left`). The CSS animates the native `<dialog>` in and out with `@starting-style` and `allow-discrete`, only inside `prefers-reduced-motion: no-preference`. A closing dialog ignores clicks.
- **Feedback everywhere:** a zero-specificity base rule eases colour, border, shadow and opacity on every `a`, `button` and `summary` (150ms); a component's own `transition-*` utility wins. The focus ring is not animated.
- **Cards:** `hover-lift` (2px and `hover:shadow-md`) on food, category and account cards; mouse only; shadow only with reduced motion.
- **Badge:** `CountBadge` (now `ui/CountBadge.tsx`, re-exported from `ui/Badge`) pulses when the count rises after hydration, never on page load.
- **Reduced motion:** transitions are instant, and every animation runs once (no 0.01ms loop flicker). The spinner rests as a ring, skeletons as a cream block; loading is still announced (`aria-busy`, `role="status"`).
- **Probe:** `e2e/motion-check.mjs <outDir> [--assert]` (isolated DB only) samples overlay opacity and translate on every frame with normal and reduced motion, plus the card hover and badge pulse.

## Phase 10: admin modules, live overview and notifications

Report: [PHASE-10-ADMIN-COMPLETION-REPORT.md](PHASE-10-ADMIN-COMPLETION-REPORT.md). Definitions: [REPORTS.md](REPORTS.md), [NOTIFICATIONS.md](NOTIFICATIONS.md).

The four "Coming soon" pages are replaced by working modules, and the overview and the bell are connected. Every screen
follows the approved admin designs (`designs/3 - Admin Dashboard.html`) and reuses the existing components; no component
library was added.

| Route | Component | Permission | What it does |
|---|---|---|---|
| `/admin` | `app/admin/DashboardView.tsx` | `dashboard.view` | Today's real figures and three short lists from `GET /admin/dashboard`. Skeletons while loading; a failed load is an error with a retry (never zero); a failed refresh keeps the last real figures. Refreshes every minute, on tab focus and on order changes. |
| `/admin/menu` | `menu/MenuBoard.tsx`, `ItemDrawer.tsx`, `CategoryDialog.tsx` | `menu.view`; changes `menu.manage`; switch `menu.toggle_availability` | Figures, categories (add, edit, reorder, switch on / off, delete when empty), dishes (search, filters, sorting, paging on the server, "Available" switch, add / edit drawer with portions and add-ons, remove and restore). |
| `/admin/customers` | `customers/CustomersBoard.tsx`, `CustomerDrawer.tsx` | `customers.view`; export `customers.export` (Owner) | Read-only directory with server-side search by name or mobile number, filters, sorting, paging; detail drawer with addresses and paged order, booking, enquiry and payment history. |
| `/admin/settings` | `settings/SettingsBoard.tsx`, `SettingsSections.tsx`, `NotificationPreferences.tsx` | `settings.view`; saving `settings.manage` (Owner) | Sections: Business profile, Hours, Ordering, Payments and GST, Table booking, Party hall, Notifications, Policies. One explicit Save per section, "Discard changes", a prompt before leaving unsaved changes, read-only for Managers. Table booking and party hall open their existing setup drawers. |
| `/admin/reports` | `reports/ReportsBoard.tsx`, `components/admin/Charts.tsx` | `reports.view` (payment report also `payments.view`) | Period chips (Today, Yesterday, Last 7 / 30 days, Custom), summary cards, a money-per-day chart, six report sections each with "How this is counted" and Export CSV. |
| `/admin/notifications` | `notifications/NotificationsBoard.tsx` | any staff | All of the signed-in staff member's notifications (paged, Unread filter, Mark all as read) and their own preferences. |

Shared pieces added:

- `components/admin/Notifications.tsx`: `StaffNotificationsProvider` (mounted in `AdminShell`), `NotificationBell` (admin
  header and mobile app bar; unread `CountBadge`; panel in the shared `Drawer`, so focus, Escape and focus return behave
  as everywhere else), `NotificationList`.
- `components/admin/Charts.tsx`: `BarChart` (scale from zero, an image with a text summary plus the same data as a
  visually hidden table, an empty message instead of flat bars) and `ShareList` (labelled share bars). Plain elements and
  design tokens; there is no chart library in the project.
- `lib/admin-menu.ts`, `admin-customers.ts` (`downloadCsv`), `admin-settings.ts`, `admin-reports.ts`,
  `admin-notifications.ts`, `notification-stream.ts` (`/ws/notifications` with reconnect, poll and visibility refresh).
- `AdminPanel` is now a labelled region (its heading names it).

Rules kept on every new screen: money arrives as text and is only formatted (`formatInr`); lists are searched, sorted
and paged by the API; controls a role may not use are not rendered, and the API refuses them anyway; a failed request
shows an error and a retry; forms validate before sending, show the server's field errors and keep what was typed;
motion uses the existing tokens and stops with reduced motion.

Tests: `app/admin/menu/menu-board.test.tsx`, `customers/customers-board.test.tsx`, `settings/settings-board.test.tsx`,
`reports/reports-board.test.tsx`, `dashboard-view.test.tsx`, `components/admin/notifications.test.tsx`. Browser:
`e2e/phase10-admin.mjs` (isolated database only). `src/test/setup.ts` gives the bell an empty list and no live channel
by default, so other tests never call an API.

Superseded statements above: the notification bell is shown (it works); `/admin/menu`, `/admin/customers`,
`/admin/reports` and `/admin/settings` are no longer "Coming soon" pages (`ComingSoon` remains for future sections); the
overview no longer says "Not connected yet".
## My Account (customer) redesign

- **Account home (`/account`):** a "My Profile" card first (avatar with the customer's initials, name, mobile, email if
  there is one, member since, Edit Profile), then one card per section (My Addresses, My Orders, My Bookings, Settings)
  and Log out. Centred column, two card columns from 640px, one on phones.
- **No horizontal tabs** at any width. Section pages keep a vertical side navigation on large screens; on phones and
  tablets the green app bar shows the section name and its back arrow returns to `/account`.
- **No website footer** in the account area (`AccountFrame` passes `footer={false}` to `CustomerShell`); every other
  page keeps it.
- Entrance uses the shared `animate-rise-in` / `stagger` utilities and `hover-lift`; all off under reduced motion.
- The notification preferences table now fits a 390px phone without sideways scrolling.
- Check: `node e2e/account-preview.mjs` (answers the customer's own API calls in the browser with test data, so it
  needs no login and writes nothing). Screenshots: `docs/design/screenshots/account-redesign/`.

## Book a Table (customer) enhancement

- **Progress line** above the form: Date & guests → Time → Your details, each complete (tick), current (gold number,
  `aria-current="step"`) or still to come; one 40px row, fits a 320px phone.
- **Date cards:** equal width, weekday (or Today / Tomorrow), day, month; selected = green fill plus a gold marker. The
  row scrolls inside its own box with snap points and keeps the selected date in view.
- **Guests:** round 44px − / + buttons and a large count; stops at the limits. **Seating preference** now sits in the
  same card, so the form always has three steps.
- **Time:** an even grid of time cards (three across at 320px). A date with no times shows "No available times for this
  date" with a "Choose another date" button that moves focus to the dates. Times always come from the API.
- **Booking bar (below 1024px):** `position: sticky`, not fixed. It rides at the bottom while the form scrolls and rests
  after the last field, so it cannot cover a field and the page needs no spare padding. It shows date · time · guests
  and what is still needed ("Choose a time", "Add your name", "Ready to book"), respects the safe-area inset, and stops
  sticking on screens under 520px tall (phone keyboard open). A field that takes focus behind the bar is scrolled clear.
- **Unchanged on purpose:** Confirm stays enabled once a time is chosen even if the name is empty; pressing it then
  shows "Please enter your name" and focuses the field (existing validation, pinned by existing tests).
- The booking summary panel is desktop-only (1024px+); tablets use the bar.
- Check: `node e2e/booking-preview.mjs` (answers the booking API calls in the browser with test data; nothing is sent).
  Screenshots: `docs/design/screenshots/book-a-table-redesign/`.

## Party Hall (customer) redesign

- **Photo panel:** no hall photos have been supplied, so it stays a branded panel that says "Party hall photos coming
  soon" (gold inner frame, shorter on phones). It never shows stand-in photography.
- **About the hall:** white card; description and icon rows for capacity, catering, timings and location, all from the
  hall configuration.
- **Packages:** stacked on phones, a grid from 640px; one package fills the column instead of a narrow carousel card.
  Button "Select Package"; the chosen card gets a green border, soft fill and a "Selected" badge. Pressing it again
  removes the choice (a package is optional).
- **Event details:** the guest field shows the configured capacity, carries it as `min` / `max`, and reports the same
  three rules the API enforces, in the API's wording, while typing (hall capacity, hall minimum, package minimum).
  The hard-coded placeholder "e.g. 60" is gone. A date with no free slot says so under the Time slot field.
- **Notice:** "This is an enquiry, not a confirmed booking. Our team will contact you." in a soft green box above the bar
  (phones, tablets) and in the summary panel (desktop).
- **Enquiry bar (below 1024px):** sticky, same behaviour as Book a Table (see above); shows the estimate or the event
  type and what is still missing. `lib/sticky-bar.ts` holds the shared focus guard.
- **Footer:** `CustomerShell footer="compact"` on this page only: below 768px the brand block and social column are
  left out and the link columns sit three across. All links stay.
- Check: `node e2e/party-hall-preview.mjs`. Screenshots: `docs/design/screenshots/party-hall-redesign/`
  (`party-hall-real-config-*` use the real published configuration; the rest use test data).

## Menu (customer) redesign

- **Search:** pill input, placeholder "Search dishes...", a clear (×) button while there is text. Same matching as
  before (name and description).
- **Filters:** Any diet / Veg only / Non-veg / Available now as chips with a green or red diet mark; they wrap onto a
  second line on phones instead of scrolling sideways. They combine with search, sort and the category as before.
- **Categories:** the configured categories as chips (phones, tablets) or the side list (desktop); 44px tap area.
- **Pickup notice:** built from the published ordering settings (`orderingNotice`): only the modes that are switched on,
  "Online ordering is not open right now…" when it is closed, and delivery always "coming soon".
- **Food cards:** 96px rounded photo in the phone row, two-line description, clear price, "Unavailable" in text. Without a
  photo the tile shows a cutlery icon on a soft green wash ("Food photo" on the large card) and never a stand-in picture.
  A simple dish already in the cart shows − n + in place of Add; it is the real cart line, and − at 1 removes it.
- **Cart bar (below 1024px):** appears only while the cart has items; sticky, with the item count and "View Cart".
  It shows no amount, because totals are priced by the server on the cart page.
- **Empty states:** no match (names the search text), nothing available right now, empty category, empty menu.
- **Footer:** compact on phones on the menu pages (`footer="compact"`).
- Check: `node e2e/menu-preview.mjs` (uses the published menu; read-only, blocks every write to the API).
  Screenshots: `docs/design/screenshots/menu-redesign/`.

## Dropdowns (one shared component)

Every single-choice dropdown on the site is `Select` from `components/ui/Field.tsx`. Use it for any new one; do not
write a `<select>` by hand.

- It is a real `<select>` (the form control: value, `onChange`, `name`, `required`, `disabled`, label, hint, error,
  keyboard and screen reader) with the site's own trigger and option list drawn over it. The browser's popup is never
  shown. Controlled and uncontrolled use, validation, form submission, `userEvent.selectOptions` and the browser
  scripts that set a select's value all behave as with a plain select.
- Trigger: 48px, value, chevron that turns when open, green border on focus. `variant="pill"` for toolbars (Menu sort).
- List: white, rounded, soft shadow, 44px options, selected option on light green with a tick, unavailable options
  shown but not selectable, scrolls when long, same width as the trigger, opens upwards when there is no room below.
- Mouse / touch: tap the trigger, tap an option, tap outside to close. Keyboard: ↑ ↓ Home End change the value,
  Enter / Space open and close, Escape closes, Tab moves on.
- Not this component: the action menus (`Dropdown`: account menu, category actions), date fields (native date input),
  and the date / time / chip pickers, which are different kinds of control.
- Entrance animations (`animate-rise-in`, `animate-pop-in`) fill "backwards" only, so a finished section does not stay
  in its own stacking layer and cover a list opened in the section before it.
- Check: `node e2e/dropdown-preview.mjs`. Tests: `components/ui/select.test.tsx`.
  Screenshots: `docs/design/screenshots/dropdown-standard/`.

## Customer website motion (scroll reveals, hero entrance)

Report: [CUSTOMER-PANEL-ANIMATION-ENHANCEMENT-REPORT.md](CUSTOMER-PANEL-ANIMATION-ENHANCEMENT-REPORT.md).

- `Reveal` (block) and `RevealText` (heading, word by word) from `components/ui/Reveal.tsx`; `Carousel` from
  `components/ui/Carousel.tsx`. No animation library.
- A block is hidden only while it is below the screen and waiting; never on the server, without IntersectionObserver,
  with reduced motion, or when already on screen at load. It appears once and is then left alone.
- Use `RevealText` for hero, promotional and section headings only, not for body text. `PageHeader` and
  `SectionHeading` already use it.
- Limits (enforced by `motion-step9.test.tsx`): interaction feedback 250ms or less; reveals 700ms or less; hero
  entrance 1100ms or less; all of it inside `prefers-reduced-motion: no-preference`.
- Check and screenshots: `node e2e/site-shots.mjs after --check`.

## Map (Leaflet + OpenStreetMap)

Report: [CUSTOMER-MAP-INTEGRATION-REPORT.md](CUSTOMER-MAP-INTEGRATION-REPORT.md).

- `RestaurantLocationMap` and `LocationLinks` from `components/maps/RestaurantLocationMap.tsx`; configuration and link
  builders in `lib/maps.ts`. Used on Home ("Visit Caffino Grand"), Contact and Party Hall ("Find the venue").
- The position is the latitude / longitude published in Admin → Settings → Business profile. It is never hard-coded
  or guessed: without it the map box shows "Map location coming soon" and no links are shown.
- Leaflet is loaded only when a map box comes within 300px of the screen. One map per page.
- Tiles default to OpenStreetMap's public servers (best effort, no guarantee). To use a hosted provider set
  `NEXT_PUBLIC_MAP_TILE_URL` and `NEXT_PUBLIC_MAP_TILE_ATTRIBUTION`.
- Check: `node e2e/map-preview.mjs` (uses a labelled test pin inside the test browser only).

## Premium menu (Phase 11): dish presentation fields, demo menu, homepage collections

- **New dish fields** (migration V17, all optional): full description, original ("was") price, Bestseller and New
  flags, dietary information. Public API: `originalPrice`, `bestseller`, `newArrival`, `prepTimeMinutes` on every dish;
  `longDescription`, `dietaryInfo` on the dish page. Admin → Menu → dish form edits all of them.
- **Photos without uploads:** the admin form's Photo field takes a path on this website (`/menu/…`) or an https address
  (validated on both sides; no other scheme). There is still no upload storage.
- **Cards:** Bestseller (gold) and New (green) text badges, struck-through earlier price. **Menu:** Bestsellers filter
  (shown only when a menu marks any), category descriptions under section headings.
- **Dish page:** full description, dietary information, badges, "was" price.
- **Homepage** (`components/home/MenuCollections.tsx`): hero photo of a featured dish, Bestsellers, Today's Offers
  (dishes with a higher "was" price), New on the Menu, and themed collections matched against the restaurant's own
  category names. Each appears only when the published menu has dishes for it; nothing is hard-coded.
- **Menu data** is the official menu, loaded into the database by `scripts/menu` (README there); the app holds no dish list. The
  former invented demo menu has been removed.
- Check: `node e2e/premium-menu-check.mjs` (refuses to run unless the API is on the demo database).
