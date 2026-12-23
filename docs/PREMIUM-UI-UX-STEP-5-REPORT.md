# Caffino Grand — Phase 9.5 Step 5 report: table booking and Party Hall

**Date:** 2026-11-13.

**Scope:** the customer-facing table-booking and Party Hall screens:
- `/book-a-table` and `/bookings/[n]`;
- `/party-hall` and `/party-hall/enquiries/[n]`;
- the booking status shown in the account.

**Step 6 has not been started.** Online ordering is **OFF**.

Related documents:
- [FRONTEND.md](FRONTEND.md) § "Phase 9.5 Step 5"
- [PREMIUM-UI-UX-AUDIT.md](PREMIUM-UI-UX-AUDIT.md)
- [TABLE-BOOKING.md](TABLE-BOOKING.md) and [PARTY-HALL.md](PARTY-HALL.md) (both unchanged)

## 1. Summary

Both journeys keep their workflows exactly. Every refinement is in how they read and respond:

- **Clear step progression.** Checkout, Book a Table and the Party Hall enquiry now share one step card
  (`FormStep`). A step's number turns into a tick when it is complete, and screen readers hear "(complete)".
  This replaces three separate copies of the same component.
- **Verified number.** Shown as text with a "Verified" badge (`VerifiedPhone`), not as an empty-looking disabled
  input. Signed-out visitors are told it will be verified with a one-time code.
- **Time slots.**
  - Full or booked slots are struck through and disabled, in addition to their "Full" / "Booked" label.
  - A time error from the server is linked to the time options (`aria-describedby`, `aria-invalid`).
  - Keyboard selection (from Step 3) is unchanged.
- **Validation.**
  - After a failed confirm or send, the first problem is scrolled into view and focused.
  - The chosen date, time and other entries are kept.
  - Nothing is submitted.
- **Status wording.** Customers see **"Pending review"** (PENDING_APPROVAL) and **"Not attended"** (NO_SHOW). Staff
  wording and the internal values are unchanged.
- **Booking confirmation.**
  - "Booking reference #n" is listed first.
  - With no restaurant phone on file, "contact the restaurant" is now a link.
- **Party Hall form.**
  - The first step says plainly: *"An enquiry, not a booking: our team confirms availability and sends a
    quotation."*
  - Event types are a proper toggle-button group.
  - The estimate is shown in Inter.
- **Quotation and payment clarity.** On the enquiry page, the quotation card separates:
  - **Quotation total**;
  - **Advance needed to confirm**;
  - **Paid so far**;
  - **Advance / Balance due now**, shown only when the API offers an online payment, using the API's own amount.
    Nothing is calculated in the browser.

  It carries a **"Not confirmed yet" / "Booking confirmed"** badge. Only the CONFIRMED and COMPLETED statuses count
  as confirmed, so a quote or an advance alone never reads as a booking. The existing line "This is not a confirmed
  booking until the full advance is received and our team confirms it" is kept.
- **One clear primary action.**
  - "Back to Home" becomes a quiet button whenever a payment or WhatsApp action is offered.
  - The booking summary bar stays visible up to 1024px, so "Confirm Booking" is always within reach on tablets
    (P3-7). The WhatsApp button is lifted above that bar in this range too.

## 2. Audit findings addressed

| ID | Status |
|---|---|
| P3-7 (booking summary bar up to `lg`) | Resolved |
| P3-9 (booking no-phone fallback) | Resolved |
| P2-32 (shared primitives) | Further progress: `FormStep` replaces the three local step cards |

**Earlier Step 3 fixes still in place.**
- P2-7: step hints on mobile.
- P2-17: radio semantics and time-slot keyboard.
- P2-18: booking cards clickable.
- P2-38: hall gallery.
- P3-8: one filled button.
- P3-10: "Selected" package state.

Step 5 also covers the brief's own requirements that were not separate audit rows: progression, verified number,
slot states, error association and focus, status wording, quote and payment clarity, and confirmed versus not
confirmed.

## 3. Customer routes and components refined

| Route / component | Change |
|---|---|
| `/book-a-table` (`BookTableView`) | `FormStep` ticks; `VerifiedPhone`; struck-through unavailable slots; linked and focused time error; focus on the first problem; skeletons; `Alert`; summary bar up to 1024px; guest count in Inter |
| `/bookings/[n]` (`BookingConfirmedView`) | Reference row first; "Pending review" / "Not attended" wording and headings; contact link when there is no phone |
| `BookingStatus` (account and booking pages) | Customer wording and explanations |
| `/party-hall` (`PartyHallView`) | `FormStep` ticks with the "enquiry, not a booking" line; `VerifiedPhone`; event-type group; focus on the first problem; `Alert`; estimate in Inter |
| `/party-hall/enquiries/[n]` (`EnquiryView`) | Quotation card (total, advance needed, paid so far, API "due now", confirmed / not-confirmed badge); "Back to Home" quiet when a payment is offered |
| `/checkout` (`CheckoutView`) | Moved onto the shared `FormStep`, `VerifiedPhone` and `focusFirstProblem` (no visible change) |
| `TimeSlotPicker` | `describedBy` / `invalid`; struck-through unavailable times |

## 4. Files

**Created (5).**
- `apps/web/src/components/ui/FormStep.tsx`
- `apps/web/src/components/auth/VerifiedPhone.tsx`
- `apps/web/src/lib/focus.ts`
- `apps/web/src/components/booking/booking-hall-refinements.test.tsx` (10 tests)
- This report.
- Screenshots (§7).

**Modified: application code (10).**
- `app/book-a-table/BookTableView.tsx`
- `app/bookings/[bookingNumber]/BookingConfirmedView.tsx`
- `app/party-hall/PartyHallView.tsx`
- `app/party-hall/enquiries/[enquiryNumber]/EnquiryView.tsx`
- `app/checkout/CheckoutView.tsx`
- `app/globals.css` (WhatsApp lift for the booking bar between 768 and 1023px)
- `components/booking/BookingStatus.tsx`
- `components/booking/TimeSlotPicker.tsx`
- `lib/status.ts` (customer wording only)

**Modified: tests (2).**
- `components/customer-refinements.test.tsx`: the Step 3 wording test now expects the approved Step 5 wording, and
  also checks that "Not attended" is customer-only.
- `apps/web/e2e/fixtures.mjs`: the **data-safety guard** (§9).

**Modified: documentation (2).** `docs/FRONTEND.md`, `docs/PREMIUM-UI-UX-AUDIT.md`.

**Removed:** none. The local `Step` components in checkout, booking and Party Hall were replaced by `FormStep`.

**Earlier test fixes: all intact.**
- The ordering payment-option wait.
- The cart-total wait.
- The refund test's 15-second timeout.
- The booking test's `LOADED` waits.
- The booking-cleanup fix.

## 5. Mobile and desktop verification

All browser runs used the **isolated** test database (§9). All passed:

| Check | Result |
|---|---|
| `responsive.mjs` | 360, 390, 768, 1024, 1280 and 1440px. No horizontal overflow, no CSP violations. **144 / 144.** The booking page was covered with time slots, because the isolated database could be seeded. |
| `booking.mjs` | Book a Table and the confirmation, desktop (1440) and mobile (390), including joined tables, the Party Hall hand-off and the approval request. **13 / 13.** |
| `party-hall.mjs` | Landing, form, enquiry sent / confirmed and mobile. **12 / 12.** |
| `payments.mjs` | Party Hall advance and balance online with the fake Razorpay, desktop and mobile. **13 / 13.** |
| WhatsApp button vs the booking summary bar (measured) | At 390px and 900px: button bottom 96px above the edge, bar top at 81px. No overlap at either width. |

## 6. Accessibility improvements

- **Step completion** is announced ("(complete)"), not shown by colour alone.
- **Time-slot errors** are the radio group's accessible description, and the group is marked invalid.
- **Failed submit:** focus moves to the first invalid field or message. Entries and the chosen slot are kept.
- **Unavailable slots** are disabled, labelled ("Full" / "Booked") and struck through. Three signals, none relying
  only on colour.
- **Event-type chips** are a toggle-button group; they were chips inside a radiogroup.
- **Verified number** is plain text, not a disabled input that some screen readers skip.
- **Quotation card:**
  - each amount has its own label;
  - the confirmation state is a text badge;
  - "due now" appears only when real.
- **Contact fallback** is a real link instead of grey text.

## 7. Screenshots

All in `docs/design/screenshots/phase-9.5-step-5/`. They come from the isolated test database ("E2E" data); no real
records appear.

| Folder / file | Files | Covers |
|---|---|---|
| `booking/` | 14 | Booking closed (unconfigured), large group with joined tables, Party Hall hand-off, the booking page on desktop and mobile (date, guests, slots, ticks), confirmation on desktop and mobile, account bookings on mobile, plus the admin views exercised by the suite |
| `party-hall/` | 12 | Hall closed, enquiry form, enquiry sent, admin quote, partial advance, confirmed (admin and customer), mobile hall page and enquiry |
| `payments/` | 18 | Includes hall advance due and pay (desktop / mobile), advance paid, balance due, stale checkout closed, and the order payment states |
| `ordering/` | 15 | Ordering regression |
| `booking-bar-whatsapp-390.png`, `-900.png` | 2 | The measured check in §5 |

**The quotation card** is in `payments/12-hall-pay-advance-desktop.png` and `13-…-mobile.png`. It shows:
- quotation total ₹40,000;
- advance needed ₹10,000;
- paid so far ₹0;
- advance due now ₹10,000 (from the API);
- the "Not confirmed yet" badge.

**Note.** `payments/12-hall-pay-advance-desktop.png` was captured before one last change. That change made
"Back to Home" a quiet button when a payment is offered. The suite was then re-run on the rebuilt version, and the
re-captured screenshots replace the earlier ones.

## 8. Exact test results (2026-11-13)

**Code checks.**

| Check | Result |
|---|---|
| TypeScript | Pass |
| ESLint (`src` and `e2e`) | Pass, 0 problems |
| Vitest, full suite (185 = 175 + 10 new) | **185 / 185** on three consecutive runs |
| Step 5 component tests (`booking-hall-refinements.test.tsx`) | **10 / 10** |
| Production build | Pass, built twice; the second build included the final "Back to Home" change |

**Browser suites** (production build; API on the **isolated** database `caffino_grand_e2e` with fake Razorpay keys;
`E2E_DB=caffino_grand_e2e`).

| Suite | Result |
|---|---|
| `booking.mjs` | 13 / 13 |
| `party-hall.mjs` | 12 / 12 (and again after the rebuild: 12 / 12) |
| `ordering.mjs` | 13 / 13 |
| `payments.mjs` | 13 / 13 (and again after the rebuild: 13 / 13) |
| `auth-flow.mjs` | 14 / 14 |
| `website.mjs` | 17 / 17 |
| `responsive.mjs` | 144 / 144 |
| WhatsApp / booking-bar measurement | No overlap at 390 and 900px |

## 9. Tests not run, and how test data was kept safe

**All requested suites ran.** None had to be skipped, because they ran against an isolated database instead of the
business database.

**How the data was protected.**

1. **Isolated database.** `caffino_grand_e2e` was created in the existing Postgres container, as an empty database
   owned by the app user. The API under test was started with `POSTGRES_DB=caffino_grand_e2e`. Its log confirms the
   connection: `jdbc:postgresql://localhost:5433/caffino_grand_e2e`. Flyway built that database's schema from the
   15 migrations.
2. **Fixtures guard (new, `e2e/fixtures.mjs`).** Every fixture now refuses to run unless `E2E_DB` names a database
   other than `caffino_grand`.
   - Verified: no `E2E_DB` → refused; `E2E_DB=caffino_grand` → refused; `E2E_DB=caffino_grand_e2e` → connected to
     `caffino_grand_e2e`.
   - The earlier booking safeguard is unchanged and still applies inside whichever database is used.
3. **Fake Razorpay.** Fake keys and the fake API base (127.0.0.1:4010) only.
4. **Cleanup.** After the runs, the servers were stopped and **the isolated database was dropped**. Only
   `caffino_grand` remains.

**Effect on future runs.** Because of the guard, the browser suites can no longer run against the business
database by mistake. Running them now needs the isolated-database steps in FRONTEND.md § Step 5.

## 10. Known issues and deferred findings

- **Wording.** The customer wording "Pending review" and "Not attended" replaces Step 3's "Awaiting confirmation"
  and "No-show" for customers only.
- **Dialog and empty-state titles** remain Playfair (typography sign-off, P2-11).
- **Motion items** belong to Step 9.
- **Admin booking and Party Hall screens** (table squeeze, action stacks and so on) belong to Step 6.
- **The full booking browser suite cannot run against the real database while your booking hours exist.** By
  design, it now always runs against an isolated database.

## 11. Confirmation: no backend, API, database, payment or business-rule changes

- **Unchanged:**
  - backend code;
  - API contracts and endpoints;
  - database schema and migrations;
  - availability, slot generation and validation;
  - table capacity and assignment;
  - approval rules;
  - Party Hall enquiry and quotation workflows;
  - advance requirements;
  - payment verification and refunds;
  - Razorpay configuration;
  - `.env` files and secrets, infrastructure and production settings;
  - `designs/`.
- **The only database operation** outside the isolated test database: creating and later dropping
  `caffino_grand_e2e`. It was never connected to the business data.

## 12. Friday booking hours

The real table-booking hours are exactly **Friday 08:00–16:00, closes next day** (`5 08:00:00-16:00:00+1`), both
before and after all testing. The fingerprint of all business hours is identical.

## 13. Booking and Party Hall records

Business database before and after the browser runs:

| Item | Before = After |
|---|---|
| Table bookings | identical fingerprint (none present) |
| Restaurant tables | identical fingerprint (none present) |
| Party Hall bookings / enquiries | identical fingerprint (none present) |
| Booking payments | identical fingerprint (none present) |
| Restaurant settings | identical fingerprint |
| Orders, including order #28 (READY / PARTIALLY_REFUNDED / ₹80.00) | identical fingerprint |
| Payments / transactions / refunds / webhooks | identical fingerprints |
| Customer accounts | 99, identical fingerprint |
| Staff / Owner | 1 / 1 |
| Audit rows | 946 = 946 (nothing was written) |

The tests created **no customer accounts in the business database**. Their OTP sign-ins went to the isolated
database, which was dropped afterwards.

## 14. Online ordering

`accepting_orders` is **false** before and after. Online ordering was not enabled anywhere outside the isolated
test database.

## 15. Razorpay

No real Razorpay request was made. The API ran with the fake e2e keys and the fake API base, and its log never
mentions `api.razorpay.com`.

**Step 6 has not been started.**
