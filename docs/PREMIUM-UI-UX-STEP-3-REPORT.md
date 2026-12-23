# Caffino Grand — Phase 9.5 Step 3 report: customer website refinement

**Date:** 2026-11-13. **Scope:** the customer-facing findings of [PREMIUM-UI-UX-AUDIT.md](PREMIUM-UI-UX-AUDIT.md):
home, menu, item detail, cart, checkout, order tracking, account, table booking, Party Hall, About, Contact,
policies and error pages. **Step 4 has not been started.**

Related documents: [design/DESIGN-FOUNDATION.md](design/DESIGN-FOUNDATION.md) (Step 1),
[PREMIUM-UI-UX-STEP-2-REPORT.md](PREMIUM-UI-UX-STEP-2-REPORT.md), [FRONTEND.md](FRONTEND.md)
§ "Phase 9.5 Step 3" and [design/COMPONENT-SPECS.md](design/COMPONENT-SPECS.md) §2.18, §3.2 and §4.x
(mobile app bar).

> **Please read §9 first.** During the browser regression, the existing booking test's cleanup deleted the
> table-booking opening window you had saved while inspecting the site (Friday 08:00–16:00, "closes next day").
> The automatic permission check blocked my attempt to put it back directly. Nothing else of yours was changed,
> apart from switching online ordering back OFF as you instructed.

## 1. Summary

The customer site keeps its approved look. It now reads consistently, behaves better on phones, and looks
finished even without the restaurant's photos.

- **One customer vocabulary.** Customers no longer see staff pipeline words such as "Approval", "Lost" or
  "Quote sent". An order, booking or enquiry status reads the same on every customer screen.
- **Mobile.**
  - The cart is reachable from the menu's app bar.
  - The WhatsApp button moves above sticky action bars, so it can never cover "Place Order", "Proceed to
    Checkout" or "I've arrived".
  - Sticky bars clear the iPhone home indicator.
  - On the item page, the sticky bar says why a dish can't be added, instead of showing an active stepper next to
    a disabled button.
- **Order tracking.**
  - Amber "Payment didn't go through" state instead of a green "waiting" circle.
  - Reassurance copy in neutral tones instead of error red.
  - The pickup code comes first once the order is ready.
  - "Arrival noted · time" shown as a success chip.
  - A reached "Ready" step shows as done.
- **Checkout.**
  - After a failed "Place Order", the first problem is scrolled into view and focused.
  - The closed reason sits next to the button.
  - Step hints show on mobile.
  - The mobile summary lists the items and the coupon field.
- **Money** is shown in Inter with tabular figures on every customer screen. The rupee sign no longer uses
  Playfair.
- **Placeholders.**
  - A new `BrandPlaceholder` (the gold "G" monogram on deep green, green 700 or cream) replaces the flat mint tiles
    on the home hero, promo cards, Visit Us, About, the Party Hall gallery and the Contact map.
  - Each placeholder has an honest caption, such as "Signature dish photo coming soon".
  - No stock or AI imagery is used.
- **Accessibility.**
  - Unique coupon field ids.
  - Time slots follow the radio pattern.
  - The seating options are a proper toggle-button group.
  - The menu announces a result count instead of re-reading every card.
  - The unauthorized page has an h1.
  - 44px tap targets for remove, back and cart.

## 2. Audit findings addressed

**Resolved (35).** Each is marked in the audit table.

| ID | Finding |
|---|---|
| P0-4 | Mobile menu cart access |
| P0-5 | WhatsApp button covering sticky actions |
| P1-1, P1-2 | Customer status wording and consistency |
| P1-4 | Safe-area padding |
| P1-5 | Arrival chip and hint |
| P1-6 | Payment-failed hero and tone |
| P1-7 | Pickup code first when ready |
| P1-8 | "Pay now" in account orders |
| P1-9 | Checkout focuses the first error |
| P1-10 | Item sticky bar while ordering is closed |
| P1-11 | Coupon ids |
| P1-12 | Branded placeholders |
| P1-27 | "Any diet" chip and sort on mobile |
| P1-28 | About brand panel |
| P2-1 | Home grids with few items; Visit Us |
| P2-2 | Menu result announcement |
| P2-3 | Sticky category list |
| P2-4 | Food card unavailable state and hover |
| P2-5 | Item cart count |
| P2-6 | Clear-cart confirmation; remove target |
| P2-7 | Step subtitles on mobile |
| P2-8 | Checkout closed reason; mobile items and coupon |
| P2-10 | Session skeleton |
| P2-12 | Contact map placeholder |
| P2-13 | Policy prose |
| P2-14 | Unauthorized / error pages |
| P2-17 | Booking radio semantics |
| P2-18 | Booking cards clickable |
| P2-38 | Hall gallery |
| P3-1 | No "0" cart badge |
| P3-3 | About arrows |
| P3-5 | Policy contact link |
| P3-8 | One filled button on booking / enquiry pages |
| P3-10 | Party Hall "Selected" state |

**Partly resolved (3).**

| ID | What is done | What remains |
|---|---|---|
| P1-3 | Money on customer screens | The admin order board (Step 7) |
| P1-13 | "Added" button state | Cart-badge bump (motion, Step 9) |
| P2-9 | Reached-step treatment | Live transitions (motion, Step 9) |

**Not changed.**
- **P0-6:** the policy text still has to come from the owner. The pages render it properly once it is entered.
- **Out of Step 3 scope:** P2-11 (typography sign-off: dialog and empty-state titles stay Playfair, as allowed),
  P2-15 (chip height) and P2-16 (motion).

## 3. Customer routes and screens refined

| Route | Changes |
|---|---|
| `/` | Branded hero and promo panels; Special Picks centred when there are fewer than three; Visit Us two-column with a brand panel |
| `/menu`, `/menu/[category]` | Cart in the mobile app bar; "Any diet"; sort on mobile; announced result count; sticky side list; card hover and unavailable state; "Added" feedback |
| `/menu/item/[slug]` | Mobile bar shows the reason when a dish can't be added; cart count; Inter price; input focus without layout shift |
| `/cart` | Inter money; clear-cart confirmation; 44px remove; `Alert` for paused ordering; shared `Skeleton` |
| `/checkout` | `Alert` notices; focus on the first problem; closed reason by the button; mobile items and coupon; subtitles on mobile; Inter total |
| `/orders/[orderNumber]` | State-toned hero; payment-failed copy; pickup code first at READY; arrival chip; reached-step treatment; shared customer status map |
| `/account/orders`, `/account/bookings` | "Pay now"; customer status labels; whole cards clickable; skeletons |
| `/book-a-table`, `/bookings/[n]` | Subtitles on mobile; seating group; time-slot keyboard; customer labels; one filled action |
| `/party-hall`, `/party-hall/enquiries/[n]` | Branded gallery panel; selected-package state; Inter prices; customer labels; one filled action |
| `/about`, `/contact`, `/privacy`, `/terms`, `/refund-policy` | Brand panel and arrow icons; map panel; policy paragraphs and contact link |
| `/unauthorized`, error boundary | Wording for everyone plus an h1; the site header and footer stay on errors (admin errors render without them) |
| Every customer page | `viewport-fit=cover` with safe-area padding; WhatsApp button above sticky bars; no "0" cart badge; session skeleton |

## 4. Files

**Created (3).**
- `apps/web/src/components/ui/BrandPlaceholder.tsx`
- `apps/web/src/components/customer-refinements.test.tsx` (11 tests)
- This report.
- Screenshots in `docs/design/screenshots/phase-9.5-step-3/` (see §7).

**Modified: application code (34).**
- `app/`:
  - `globals.css`
  - `layout.tsx` (viewport only)
  - `error.tsx`
  - `about/page.tsx`
  - `contact/page.tsx`
  - `unauthorized/page.tsx`
  - `account/bookings/BookingsView.tsx`
  - `account/orders/OrdersView.tsx`
  - `book-a-table/BookTableView.tsx`
  - `bookings/[bookingNumber]/BookingConfirmedView.tsx`
  - `cart/CartView.tsx`
  - `checkout/CheckoutView.tsx`
  - `orders/[orderNumber]/OrderTrackingView.tsx`
  - `party-hall/PartyHallView.tsx`
  - `party-hall/enquiries/[enquiryNumber]/EnquiryView.tsx`
- `components/`:
  - `auth/SessionGate.tsx`
  - `booking/BookingStatus.tsx`
  - `booking/TimeSlotPicker.tsx`
  - `cart/OrderableFoodCard.tsx`
  - `food/FoodCard.tsx`
  - `food/FoodImage.tsx`
  - `home/HomeSections.tsx`
  - `layout/CustomerHeader.tsx`
  - `layout/PolicyPage.tsx`
  - `layout/WhatsAppButton.tsx`
  - `menu/ItemDetail.tsx`
  - `menu/MenuBrowser.tsx`
  - `menu/MenuPage.tsx`
  - `orders/ChargesList.tsx`
  - `orders/CouponField.tsx`
  - `orders/OnlinePaymentPanel.tsx`
  - `ui/Badge.tsx` (`CountBadge` hidden at 0)
  - `ui/Feedback.tsx` (`EmptyState` h1 level)
- `lib/status.ts` (customer maps; the admin maps are unchanged)

**Modified: tests (1).** `components/menu/menu.test.tsx`. The two item tests now check more, not less: the
explanation must be the disabled button's accessible description, and the mobile bar must show the reason with no
active controls.

**Modified: documentation (3).** `docs/FRONTEND.md`, `docs/design/COMPONENT-SPECS.md`,
`docs/PREMIUM-UI-UX-AUDIT.md`.

**Unchanged.**
- **Earlier test fixes:** both still in place.
  - The ordering test waits for the payment-option state.
  - The refund test keeps its own 15-second timeout.
- **No e2e script was changed.**
- **Removed:** none.

## 5. Mobile and desktop improvements

**Mobile (390px).**
- **Cart:** reachable from the menu.
- **Sticky bars:** clear the home indicator, and the WhatsApp button moves above them.
- **Item page:** the bar says why a dish can't be added.
- **Checkout:**
  - errors are scrolled into view;
  - step hints are visible;
  - the order summary shows items and the coupon field.
- **Order tracking:** the pickup code comes first when the order is ready.
- **Booking:** step hints are visible.
- **Tap targets:** 44px for back, cart and remove.
- **Landscape:** content and drawers stay clear of the notch.

**Desktop (1440px).**
- **Home:**
  - branded hero and promo panels;
  - centred Special Picks when there are few;
  - two-column Visit Us.
- **Menu:**
  - sticky category list;
  - card hover lift;
  - outline link for unavailable dishes.
- **About:** brand panel beside the intro.
- **Money and buttons:**
  - consistent Inter money;
  - one filled action per row on the booking and enquiry pages.

**Width checks.**
- The page screenshots at 390 and 1440px show no horizontal overflow.
- The existing responsive suite passed at 360, 390, 768, 1024, 1280 and 1440px, with no CSP violations.

## 6. Accessibility improvements

- **Status wording:** customer labels in plain language; the text is the meaning, so colour is never the only
  signal.
- **Ids and descriptions:**
  - Coupon fields have unique ids, and their error is linked as the description.
  - The disabled "Add to Cart" is described by its reason.
- **Keyboard:**
  - Time slots: one Tab stop; arrows, Home and End move between open slots and choose.
  - Seating chips are a toggle-button group (they were chips inside a radiogroup).
- **Screen readers:**
  - The menu announces "N dishes" instead of the whole result list.
  - The session loading state is a skeleton plus a status message.
  - Placeholders are decorative, or labelled where they stand for content (the map).
- **Checkout errors:** the first error receives focus after a failed submit.
- **Headings:** the unauthorized page has an h1; the error page's heading level follows its context.
- **Focus without layout shift:** search, sort, item note and coupon inputs use the inset ring.

## 7. Screenshots

All in `docs/design/screenshots/phase-9.5-step-3/`.

**Production build, real data (empty menu, no photos).**
- Pages:
  - `home-{390,1440}`
  - `menu-*`
  - `about-*`
  - `contact-*`
  - `party-hall-*`
  - `book-a-table-*`
  - `cart-empty-*`
  - `login-*`
  - `privacy-*`
  - `unauthorized-*`
  - `not-found-*`
- 22 files in total.

**Flows (temporary "E2E" data, removed afterwards).**

| Folder | Files | Covers |
|---|---|---|
| `flows-ordering/` | 15 | Cart, checkout, tracking placed / ready / completed (desktop and mobile), admin board |
| `flows-payments/` | 18 | Pay online, payment failed / retry, paid, refund, Party Hall advance and balance (fake Razorpay) |
| `flows-party-hall/` | 12 | — |
| `flows-website/` | 11 | — |
| `flows-auth/` | 10 | — |
| `flows-booking/` | 2 | Only "booking closed" and the guard failure (see §9) |

Full-page captures show fixed mobile bars partway down the page. That's an artefact of capturing the whole page,
not the real layout.

## 8. Tests executed

Every result below comes from an actual run on 2026-11-13.

**Code checks.**

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | Pass |
| ESLint (`src` and `e2e`) | Pass, 0 problems |
| Vitest, full suite | **168 / 168**, twice (157 earlier + 11 new) |
| Production build | Pass (after removing the dev server's stale `.next/dev` types, a known artefact) |

**Browser regression** (production build on port 3000; API with fake Razorpay settings).

| Suite | Result |
|---|---|
| `e2e/auth-flow.mjs` | **14 / 14** |
| `e2e/ordering.mjs` | **13 / 13**. Includes checkout, tracking, drive-in arrival, pickup code and kitchen board. |
| `e2e/party-hall.mjs` | **12 / 12** |
| `e2e/payments.mjs` (fake Razorpay on 127.0.0.1:4010) | **13 / 13** |
| `e2e/website.mjs` | First run **failed** at "Add to Cart should be disabled while online ordering is switched off": ordering had been switched on (see §9). After switching ordering OFF as you instructed: **17 / 17**. |
| `e2e/responsive.mjs` | **144 / 144**, no horizontal overflow, no CSP violations |
| `e2e/booking.mjs` | **Did not run.** Its safety guard refused, because a real table-booking window existed. See §9. |

**Booking coverage instead.** The booking unit tests ran and passed (`table-booking.test.tsx` 8/8, plus the new
time-slot keyboard test).

**While the dev server was running.** Some unit tests timed out because the machine was busy (dev server plus API).
Run on their own, they passed. The final full runs above were made with only the API running.

## 9. Regressions and unresolved issues

### Your table-booking window was deleted by the booking test cleanup

**What happened.**
- At 15:49–15:50 IST, while inspecting, a staff sign-in (yours) saved one table-booking window: Friday,
  08:00–16:00, closes next day. The audit log shows `table_booking.hours_updated` with
  `{"windows": ["5 08:00-16:00+1"]}`.
- The booking suite correctly refused to run against real booking hours.
- However, its existing cleanup (`restoreBookingSetup` in `e2e/fixtures.mjs`) runs even when the setup step
  refused, and it deletes **every** `TABLE_BOOKING` row in `business_hours`. That removed your window.

**What was not affected.**
- Table-booking settings were not touched, because the guard had stopped before any setting was read or changed.
  `table_booking_enabled` is still `true`, as you left it.
- No tables, bookings or anything else of yours was removed.

**Why I did not put it back.** I tried to re-insert the exact row. The automatic permission check blocked that
direct database write, and I did not work around it.

**To restore it.** Re-enter the window in **Admin → Table bookings → Booking setup → Booking hours**:
Friday, 08:00–16:00, closes next day. This also records an audit entry. Or allow me to re-insert that exact row.

**Proposed test fix (needs your approval).**
- `restoreBookingSetup` should only delete booking hours that the test itself created; that is, only when `before`
  is set.
- `responsive.mjs` and `booking.mjs` call this cleanup, so both should be protected.
- This was outside Step 3 and was done afterwards with your approval (see the follow-up below).

**Follow-up (2026-11-13, approved by you).**
- **Window restored.** Friday 08:00–16:00, closes next day, re-inserted into `business_hours`
  (`5 08:00-16:00+1`, exactly as recorded in the audit log).
- **Cleanup fixed.** `restoreBookingSetup` in `apps/web/e2e/fixtures.mjs` now removes booking hours only when
  `seedBookingSetup` actually created them (`before` is set). A refused seed leaves the restaurant's hours
  alone.
- **Verified** against the real guard path: the seed refused, the cleanup ran, and the window was still there
  afterwards. ESLint passes. This fix protects both `booking.mjs` and `responsive.mjs`.

### Online ordering had been switched on

- At 15:47 IST your staff session ran "Resume orders" (`ordering.resumed`, `acceptingOrders: true`).
- It was still on when testing started, which explains the first `website.mjs` failure.
- As you instructed, it is now **OFF** (`accepting_orders = false`).

### Other known limits

- `viewport-fit=cover` takes effect on notched phones. Side insets are applied to the page body and dialogs, and the
  bottom inset to the mobile sticky bars.
- Admin screens were not refined in this step. The mobile fixed bar on the admin orders board does not use the
  safe-area padding yet; that is Step 6/7.
- Dialog and empty-state titles remain Playfair, pending the typography sign-off (P2-11).

## 10. Confirmation: no backend, data-model, payment or configuration changes

- **Unchanged:**
  - backend code, APIs, database schema and migrations;
  - authentication, sessions, roles and permissions;
  - order, payment, refund, booking and Party Hall business logic;
  - prices, cart, coupon and tax calculation, checkout validation;
  - Razorpay configuration;
  - `.env` files and secrets, infrastructure and production settings;
  - `designs/`.
- **No real Razorpay request was made.** The API ran with the fake e2e keys and the fake API base
  (127.0.0.1:4010), and its log never mentions `api.razorpay.com`. The CSP test that loads the public Razorpay
  script was not run this time.

## 11. Confirmation: records and switches

Database before and after the browser runs:

| Item | Before | After |
|---|---|---|
| Order #28 | READY / PARTIALLY_REFUNDED / ₹80.00 | unchanged |
| Payments / transactions / refunds / webhooks / reconciliation reports | 1 / 4 / 8 / 14 / 1 | unchanged; fingerprints identical |
| Owner accounts | 1 | 1 |
| Staff | 1 | 1 |
| Existing customer accounts (88) | — | identical fingerprint |
| Temporary E2E dishes / staff / tables | — | 0 remaining |
| Online ordering | ON (switched on during your inspection) | **OFF** |
| Table-booking hours | 1 window | 0 after the runs; **restored to 1** in the follow-up (§9) |

**Test-created customer accounts.** This run added **5** (88 → 93). Today's total is 9, including the 4 from the
approved test-fix runs. They were not deleted, as instructed; deleting them needs your approval.

**Servers.** The dev server, production web server and API that I started were stopped, and ports 3000, 8080 and
4010 are free. The database, Redis and RabbitMQ containers were already running and were left as they were.

**Step 4 has not been started.**
