# Caffino Grand — Phase 9.5 Step 4 report: ordering and checkout

**Date:** 2026-11-13. **Scope:** the ordering journey — cart, checkout, payment presentation, order confirmation
and tracking. **Step 5 has not been started.** Online ordering is **OFF**.

Related documents: [PREMIUM-UI-UX-STEP-3-REPORT.md](PREMIUM-UI-UX-STEP-3-REPORT.md),
[FRONTEND.md](FRONTEND.md) § "Phase 9.5 Step 4", [design/COMPONENT-SPECS.md](design/COMPONENT-SPECS.md) §2.12,
[ORDERING.md](ORDERING.md) and [PAYMENTS.md](PAYMENTS.md) (both unchanged).

## 1. Summary

Most ordering findings in the audit were already resolved in Step 3. They are re-verified below and not repeated
here:
- money in Inter;
- clear-cart confirmation;
- coupon ids;
- focus on the first error;
- closed reason by the button;
- mobile summary with items and the coupon field;
- the payment-failed state;
- pickup code first when the order is ready;
- the arrival chip;
- safe-area sticky bars;
- the WhatsApp button lifted above the bars.

Step 4 finishes the journey:

- **Checkout progress at a glance.** Each step's number becomes a tick once the step is complete (Contact,
  Pickup method, Pickup time, Payment). Screen readers hear "(complete)" in the step heading.
- **Verified number** shown as a read-only row with a "Verified" badge, instead of an empty-looking disabled input
  (audit P3-6).
- **Comfortable controls.**
  - The quantity buttons keep their designed size (32 / 24px), but each gets an invisible 44×44 touch area.
  - Pickup and payment option cards no longer change size when selected (inset ring instead of a 2px border).
  - Both have a pressed state.
- **Errors.**
  - The pickup-time error is linked to its options.
  - "Focus the first problem" includes it.
  - That focus is now robust where the browser cannot scroll an element into view.
  - Entered values are kept, and nothing is submitted.
- **Payment wording.**
  - Customers see Razorpay's failure reason only when it reads as plain language (for example "Payment declined by
    the bank"). Codes, ids, JSON, URLs or very long technical text become "The payment was not completed."
  - Staff still see the full detail in Admin → Payments.
- **Tracking.** The order number is visible in the hero on phones too.
- **Cart.** The loading state uses the shared `Skeleton`.

**Unchanged:**
- business rules;
- cart, price, coupon, tax and packaging calculation;
- validation rules and required fields;
- payment options;
- order creation, state transitions, payment verification and refunds;
- API contracts.

## 2. Audit findings

**Resolved in Step 4.** P3-6: the verified phone is now a read-only row.

**Verified as still resolved (from Step 3) in the ordering and payments browser suites.**

| ID | Finding |
|---|---|
| P0-5 | WhatsApp button vs sticky bars (also measured, see §5) |
| P1-3 | Customer money (partly; the admin board is Step 7) |
| P1-4 | Safe areas |
| P1-5 / P1-6 / P1-7 | Tracking states |
| P1-8 | Pay now |
| P1-9 | Focus the first error |
| P1-11 | Coupon ids |
| P2-6 | Clear-cart confirmation |
| P2-8 | Closed reason; mobile items |

**Still open (outside Step 4 or needing other steps).**
- P1-13: cart-badge bump (motion, Step 9).
- P2-9: live status transitions (motion, Step 9).
- P2-16: dialog and toast motion.
- P2-11: typography sign-off (Playfair step and section headings stay, as approved).

## 3. Routes and components refined

| Route / component | Change |
|---|---|
| `/cart` (`CartView`) | Shared `Skeleton` while the cart loads |
| `/checkout` (`CheckoutView`) | Step completion ticks; verified-number row; pickup-time error association; robust focus helper |
| `/orders/[orderNumber]` (`OrderTrackingView`) | Order number in the hero on every width |
| `OnlinePaymentPanel` | `customerFailureReason()`: plain-language failure reasons only |
| `QuantitySelector` | 44×44 touch areas; pressed state |
| `MethodCards` | Selected state without border-width change; pressed state |

## 4. Files

**Created (2).**
- `apps/web/src/components/orders/checkout-refinements.test.tsx` (7 tests)
- This report.
- Screenshots (§7).

**Modified: application code (6).**
- `apps/web/src/app/cart/CartView.tsx`
- `apps/web/src/app/checkout/CheckoutView.tsx`
- `apps/web/src/app/orders/[orderNumber]/OrderTrackingView.tsx`
- `apps/web/src/components/food/QuantitySelector.tsx`
- `apps/web/src/components/orders/MethodCards.tsx`
- `apps/web/src/components/orders/OnlinePaymentPanel.tsx`

**Modified: documentation (3).**
- `docs/FRONTEND.md`
- `docs/design/COMPONENT-SPECS.md` (§2.12 touch-area note)
- `docs/PREMIUM-UI-UX-AUDIT.md` (P3-6 and a status line)

**Unchanged.**
- **Removed:** none.
- **E2e scripts:** none changed in this step.
- **Earlier test fixes:** all in place.
  - The ordering test still waits for the payment-option state.
  - The refund test keeps its own 15-second timeout.
  - The booking-cleanup fix in `e2e/fixtures.mjs` is intact.

## 5. Mobile and desktop results

| Check | Result |
|---|---|
| `responsive.mjs` | No horizontal overflow at 360, 390, 768, 1024, 1280 and 1440px across the customer pages. **144 / 144**, no CSP violations. |
| Ordering journey (`ordering.mjs`) | Run at 1440px (desktop) and 390px (mobile): cart, checkout, tracking placed / ready / completed, drive-in arrival, pickup code and the admin board. All 13 checks pass. |
| WhatsApp button vs sticky bar (390px, cart page) | No WhatsApp number is configured, so a stand-in with the real button's classes was injected. The button's bottom sits 96px above the screen edge; the sticky bar's top is 81px above it. No overlap, 15px gap. The bar's bottom padding is 20px plus the safe-area inset. |
| Checkout on mobile | Step ticks, verified-number row, order card with items, coupon and total, and the Place Order bar with the total in Inter. See `ordering/04-checkout-mobile.png`. |

The 768 and 1024px layouts of the signed-in cart, checkout and tracking pages were not captured separately. They
are covered by the unit tests and by the responsive suite's width checks on the public pages.

## 6. Accessibility improvements

- **Progress:** checkout steps announce "(complete)", and the visual tick is not the only signal.
- **Errors:**
  - The pickup-time error is linked to its options (`aria-describedby`, `aria-invalid`).
  - Field errors stay linked to their inputs (tested: name and vehicle number).
  - The first problem receives focus after a failed submit; typed values are kept.
- **Touch targets:** 44×44 for the quantity buttons (the visible size is unchanged).
- **Stable layout:** option cards and fields don't shift when selected or focused.
- **Plain language:** no provider codes or technical text in payment failure messages.
- **Order number:** read with the hero on every width.

## 7. Screenshots

All in `docs/design/screenshots/phase-9.5-step-4/`. They use temporary "E2E" data, which was removed afterwards.

| Folder / file | Files | Covers |
|---|---|---|
| `ordering/` | 15 | Cart (desktop / mobile), checkout (desktop / mobile), tracking placed / ready (desktop / mobile) / completed, empty cart, kitchen and manager board |
| `payments/` | 18 | Pay online, Razorpay test stand-in, payment failed with retry, paid (desktop / mobile), customer refund lines, admin payments, refund dialog, reconciliation, Party Hall advance and balance |
| `whatsapp-above-sticky-bar-390.png` | 1 | The measured check in §5 |

The payment-failure screenshot shows the plain-language reason ("Payment declined by the bank (test)").

Full-page captures show fixed mobile bars partway down the page. That's an artefact of capturing the whole page.

## 8. Exact test results (2026-11-13)

**Code checks.**

| Check | Result |
|---|---|
| TypeScript | Pass |
| ESLint (`src` and `e2e`) | Pass, 0 problems |
| Vitest (full suite, 175 tests = 168 + 7 new) | Run 1: **175 / 175**. Run 2: **174 / 175**. Run 3: **175 / 175**. |
| Checkout and cart component tests (`checkout-refinements.test.tsx`) | **7 / 7** |
| Production build | Pass |

**About Vitest run 2.** The failure was the existing `table-booking.test.tsx` test "offers joined tables…". Its
1-second `findByRole` wait ran out while the suite was running in parallel. That file passes **8 / 8** on its own;
this is the same intermittent timing issue seen in Step 3. It is not related to Step 4.

**Browser regression** (production build on port 3000; API with fake Razorpay settings).

| Suite | Result |
|---|---|
| `e2e/ordering.mjs` | First run **failed** at check 4: "Timed out waiting for cart total ₹771". The cart's price quote did not arrive within 15 s on the first request after the API started, and the API logged no error. The second run passed **13 / 13**. Nothing in the quote path was changed. |
| `e2e/payments.mjs` (fake Razorpay on 127.0.0.1:4010) | **13 / 13** |
| `e2e/website.mjs` | **17 / 17** |
| `e2e/responsive.mjs` | **144 / 144**, no overflow, no CSP violations. Its booking-setup step refused because your real booking window exists; with the fixed cleanup, the window stayed in place (verified afterwards: Friday 08:00–16:00, closes next day). |
| `e2e/booking.mjs`, `e2e/auth-flow.mjs`, `e2e/party-hall.mjs` | Not run. They are not part of the Step 4 list, and booking would refuse against your real hours anyway. |

**Razorpay.** No real Razorpay request was made. The API ran with the fake e2e keys and the fake API base, and its
log never mentions `api.razorpay.com`.

## 9. Unresolved findings

- **Ordering suite, first run.** The first cart quote after an API start can exceed the test's 15-second wait on
  this machine. The second run passed. Not changed; I'm reporting it here.
- **Intermittent booking unit test.** The 1-second wait expired under parallel load (run 2 above). A longer
  `findBy` timeout in that test would be a test-only change and needs your approval.
- **Motion items** (cart-badge bump, live status transitions, dialog and toast motion) belong to Step 9.
- **Admin order board money** (P1-3 remainder) belongs to Step 7.

### Follow-up: test-reliability fixes (approved, 2026-11-13)

**What changed (test files only).**

- **`apps/web/src/components/booking/table-booking.test.tsx`.** The waits for asynchronously loaded content
  (six `findBy` and one `waitFor`) keep the same conditions, but their limit is 10 s instead of the 1 s default.
  The six tests that use them have a 20 s test limit. No assertion changed.
- **`apps/web/e2e/ordering.mjs`.** The cart-total wait keeps the same condition, with a 60 s limit instead of the
  15 s default.
  - Cause: the cart's server quote is the run's first browser → API request, made right after the API starts.
  - It continues as soon as the total appears.
  - The ordering test's payment-option wait from the earlier fix is unchanged.

**Results.**

| Check | Result |
|---|---|
| Booking test on its own | 8 / 8, three times |
| Ordering browser test, as the first run after an API start (the earlier failure case) | 13 / 13 (64 s) |
| Ordering browser test, again | 13 / 13 |
| Payments browser test (fake Razorpay) | 13 / 13 |
| TypeScript, ESLint | Pass |

**Full unit suite (175 tests), four runs.** Runs 1, 3 and 4 passed 175 / 175. Run 2 had 5 failures:
- the tests were in unrelated files (payments, checkout refinements, admin shell);
- all hit the 5 s test timeout at the same moment;
- they normally take 1.5–2.4 s, and passed when re-run (39 / 39 in those files);
- the booking test did not fail in any run.

This points to a short machine-wide slowdown, not a test or code fault. It was not changed, because it is outside
the two approved fixes.

**Data.** Order #28 and the payment, refund and webhook history are unchanged (identical fingerprints). The Owner
account is unchanged, and your booking window is still in place. Online ordering is OFF. No real Razorpay request
was made. The test sign-ins added 3 test customers (96 → 99).

## 10. Confirmation: no backend, data-model, payment or configuration changes

- **Unchanged:**
  - backend code, APIs, database schema and migrations;
  - authentication, sessions and permissions;
  - business rules, pricing, tax, packaging, coupon and cart calculation;
  - order creation, state transitions, payment verification and refunds;
  - Razorpay configuration;
  - `.env` files and secrets, infrastructure and production settings;
  - `designs/`.
- **Database checks before and after the browser runs:**

| Item | Before | After |
|---|---|---|
| Order #28 | READY / PARTIALLY_REFUNDED / ₹80.00 | unchanged |
| Payments / transactions / refunds / webhooks / reconciliation | 1 / 4 / 8 / 14 / 1 | unchanged, identical fingerprints |
| Owner accounts / staff | 1 / 1 | 1 / 1 |
| Existing customer records | — | identical fingerprint |
| Temporary E2E dishes / staff / tables | — | 0 |
| Your table-booking window | 1 | 1 (unchanged) |

- **Test-created customer accounts.** The OTP sign-ins added **3** (93 → 96). They were not deleted; deleting them
  needs your approval.
- **Audit log.** New rows were added by the test actions only.
- **Servers.** The API and web server started for testing were stopped; ports 3000, 8080 and 4010 are free.

## 11. Online ordering

`accepting_orders` was **false** before testing and is **false** now. The suites switch it on only for the length of
their run, as before, and restore it afterwards. It was not enabled for development or production.

**Step 5 has not been started.**
