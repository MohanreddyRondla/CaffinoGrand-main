# Phase 9.5 Step 7: Kitchen Interface Premium Refinement

Date: 2026-11-13. Status: **complete, awaiting approval.** All required checks pass. The browser suites ran on an isolated test database.

## 1. Summary of changes

The kitchen board at `/admin/orders` is now built for reading at a glance:

- **Cards:**
  - Each card opens with a large order number and its status.
  - When the order was placed and how long ago is shown on every active card. The age comes from the existing `placedAt`; nothing is estimated.
  - Items are 18px with bold quantities and one line per item.
  - Each card has a coloured state edge: New amber, Preparing blue, Ready green.
  - All actions are 48px tall.
- **Tablets:** the three active columns are visible side by side from 768px. Each column scrolls on its own.
- **Phones:** the column tabs are 44px and show counts.

Unchanged:
- Order data, API calls, statuses and transitions.
- Kitchen permissions.
- The actions offered to each role.

No kitchen notes functionality and no new workflow was added.

## 2. Audit findings addressed

| ID | Finding | Result |
|---|---|---|
| P1-17 | Kitchen readability: 14px light items, 12px grey times | **Resolved.** Items 18px `ink`, bold quantities, divider per item. Time line 14px `ink-soft`. Order number 22px bold |
| P1-18 | No order age / urgency | **Partly resolved.** "Placed 9:38 PM · 8 min ago" on every active card, refreshed every 30 s, in neutral colour. The amber/red urgency stages are **not** added: their thresholds would be invented priorities and need a business decision |
| P1-19 | Notes and options only in the drawer | **Not done.** The board data has no note field, so this needs an API change (out of scope). In the drawer, item notes and the kitchen note are now highlighted |
| P1-20 | 35px buttons, 33px chips | **Resolved.** Actions 48px. Mobile column tabs 44px. The order-number button is a 44px target |
| P1-21 | 1024px falls to a 2×2 grid with Ready below the fold | **Resolved.** Three active columns from 768px, Picked up as a row below, four columns from 1280px. Active columns scroll on their own |
| P2-23 | New-order sound / tab-title count | **Not done.** This is new functionality. The existing new-order toast is unchanged |
| (spec) | Handover code in Playfair | **Resolved.** Inter bold digits (admin typography) |
| (found in testing) | Hand-over dialog opened with focus on Close, not the code field | **Resolved.** The pickup-code field is focused when the dialog opens |

## 3. Screens and components refined

- **Order cards** (`OrderCard` in `OrdersBoard.tsx`):
  - Header: the order number, which is a button that opens the order, plus a `StatusBadge`. Accepted and Preparing are told apart even though they share a column.
  - Time line: "Placed [time] · [age]". "Ready by" is shown only when the order already has that time. Picked-up cards show "Picked up [time]" instead of an age.
  - Scheduled orders and the drive-in "Customer arrived · [vehicle]" notice are kept, slightly larger.
  - Items show quantity and name. If the board preview does not list every item, a line reads "+ n more items: open the order for the full list". The count comes from the existing item total.
  - Pickup and payment badges, with the total right-aligned.
  - "Awaiting payment at the counter" is kept.
  - Actions sit side by side only when the card is wide enough (a container query). Otherwise they stack, so they are never made smaller.
- **Board:**
  - Column layout as described in §1.
  - Columns are `<section>` elements with h2 headings; cards are `<article>` elements with h3 headings.
  - Each empty column says what is empty, for example "No new orders" or "Nothing waiting for pickup".
  - Loading shows skeletons with `aria-busy`.
  - If a refresh fails while orders are already shown, a warning offers "Try again" and the last orders stay on screen.
  - The polite status line now reads like "1 new, 2 preparing, 1 ready".
  - The Pause/Resume button (managers only) is 48px.
- **Order drawer:** item rows have bold quantities. Options are readable. Item notes and the kitchen note sit on the gold note background.
- **Hand-over dialog:** the code field is focused when the dialog opens, and the digits are in Inter.
- **Shared `Chip`:** a new `size="lg"` option (44px). No new Card, Badge, Dialog, Alert or loading components were created.

## 4. Files changed

All paths are under `apps/web/`.

**Changed:**
- `src/app/admin/orders/OrdersBoard.tsx`
- `src/components/ui/Choice.tsx` (`Chip` `size` prop)
- `e2e/responsive.mjs`: `/admin/orders` added to the measured pages. This adds coverage only.

**Added:**
- `src/app/admin/orders/kitchen-board.test.tsx` (7 tests)
- `e2e/kitchen.mjs`: the kitchen browser suite. It runs only with `E2E_DB` set to an isolated database, enforced by the existing guard in `e2e/fixtures.mjs`.

**Docs:**
- `docs/FRONTEND.md`: Step 7 section.
- `docs/PREMIUM-UI-UX-AUDIT.md`: status of the items above.
- `docs/design/COMPONENT-SPECS.md`: kitchen-density note under 3.18.
- This report.

Not touched: the backend, migrations, `.env` files, `designs/` and `e2e/fixtures.mjs`. Earlier approved test fixes are unchanged.

## 5. Desktop, tablet and mobile results

These results come from `e2e/kitchen.mjs`, signed in as Kitchen staff with real orders in every state.

| Width | Layout | Checks |
|---|---|---|
| 360 | One column, 44px tabs New / Preparing / Ready with counts | No overflow; items ≥ 18px; actions ≥ 44px; no overlap or clipping |
| 390 | Same as 360 | Same as 360; hand-over dialog fits and the code field is focused |
| 768 | New, Preparing and Ready side by side; Picked up below | No overflow; items ≥ 18px; 4 actions ≥ 44px; the three active headings on one row |
| 1024 | Same as 768, next to the sidebar | Same as 768; hand-over dialog fits |
| 1440 | Four columns | Same checks |

The responsive suite also measured `/admin/orders` at 360–1920px with no overflow.

One known limit: at 1024px the heading "Ready for pickup" wraps to two lines because the column is narrow. It is readable, and it does not hide anything.

## 6. Accessibility improvements

- **Headings:** columns are h2 and each order is an h3. The order-number button's accessible name is "#13, open order details".
- **Status:** shown as text in a badge, so it does not rely on colour alone. The coloured edge is additional.
- **Contrast:** item text is `ink` and supporting text is `ink-soft`, both above 4.5:1 on white. The old muted grey on times was removed.
- **Announcements:** the polite status line gives the column counts and "Loading orders". A failed refresh is announced through `role="alert"`.
- **Touch targets:** actions are 48px, the mobile tabs 44px and the order number 44px.
- **Keyboard:** Tab from the order number reaches "Accept" with a visible 2px focus ring, and Enter accepts the order. The browser suite checks both.
- **Dialogs:** the hand-over dialog focuses the code field when it opens.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, nothing on the board animates. The order age changes text only, with no blinking or motion.

## 7. Screenshots captured

All screenshots are in `docs/design/screenshots/phase-9.5-step-7/`. Every one was taken on the isolated test database with temporary "E2E" dishes.

| File | Shows |
|---|---|
| `01-loading-desktop` | Loading state (skeletons) |
| `02-empty-desktop` | Empty state, per column |
| `03-manager-board-desktop` | Manager view (Reject + Accept unchanged) |
| `04-kitchen-desktop-1440` | Kitchen staff, desktop |
| `04-kitchen-tablet-1024`, `04-kitchen-tablet-768` | Kitchen staff, tablet |
| `04-kitchen-mobile-360/390` (+ `-preparing`, `-ready`) | Kitchen staff, phone, each tab |
| `05-card-new` | New order card |
| `06-card-accepted` | Accepted order card |
| `07-card-preparing` | Preparing order card |
| `08-card-ready-arrived` | Ready order card (drive-in arrived, awaiting counter payment) |
| `09-card-picked-up` | Picked-up order card |
| `10-keyboard-focus-accept` | Keyboard focus on Accept |
| `11-order-drawer-kitchen-note` | Drawer with the kitchen note |
| `12-handover-dialog-1024`, `12-handover-dialog-390` | Hand-over dialog |

The `regression-*` folders hold the screenshots from the regression runs: ordering, admin shell, responsive and auth.

## 8. Exact test results

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | pass |
| ESLint (src + e2e) | pass, 0 warnings |
| Vitest | **201/201**, three consecutive runs (7 new kitchen tests) |
| Production build | pass |
| Kitchen board browser (`e2e/kitchen.mjs`, new) | **15/15** |
| Ordering regression | **13/13** |
| Admin shell regression (navigation, roles, focus, dialogs) | **28/28** |
| Responsive (now including `/admin/orders`) | **150/150**; no overflow at 360–1920px; no CSP violations |
| Authentication and permission flow (`e2e/auth-flow.mjs`) | **14/14** |

The kitchen suite failed twice during development, and both times it found a real problem that was then fixed:

1. **Mobile tabs were still 33px.** The `h-11` class did not override the chip's base height. I replaced it with an explicit `Chip size="lg"`. The unit test now also asserts that the base height class is absent.
2. **The hand-over dialog did not focus the code field.** Fixed, and covered by a unit test.

No assertion was weakened and no timeout was raised.

**Database isolation for every browser run:**
- A fresh `caffino_grand_e2e` database was created.
- The API was started with `POSTGRES_DB=caffino_grand_e2e`, and `pg_stat_activity` showed connections only to it.
- The fixture guard was proven to refuse `caffino_grand`.
- The fake Razorpay keys were configured. No payment test was needed, and the API log never mentions `api.razorpay.com`.
- The servers were stopped and the test database dropped afterwards.

## 9. Tests not run and reasons

None of the required checks were skipped.

The payments browser suite was not run because this step does not touch payment code. It passed 13/13 in the Step 6 re-run.

## 10. Remaining issues

- **Order urgency colours (P1-18):** these need agreed thresholds. The audit proposed 10 and 20 minutes, but choosing them is a business decision.
- **Notes on cards (P1-19):** this needs an API change.
- **New-order sound or tab-title count (P2-23):** this is new functionality.
- **Column heading at 1024px:** "Ready for pickup" wraps to two lines.
- **Picked up on phones:** there is no phone tab for Picked up. This matches the approved design (New, Preparing, Ready) and is unchanged.

## 11. Backend, APIs, database and business rules not changed

- **Files changed:** only `apps/web` frontend files, the tests and the docs.
- **Backend and data:** there were no backend, API, schema, migration or configuration changes.
- **Workflow:**
  - The cards call the same `kitchenApi` functions.
  - Order statuses and transitions are the same.
  - The actions list (`actionsFor`) and its permission checks are unchanged; only the button size changed.

## 12. Kitchen staff permissions unchanged

Kitchen staff still see:
- Accept
- Start preparing
- Mark ready
- Handed over, for paid orders only

They still never see:
- Reject
- Collect
- Pause or resume

The browser suite asserts this at every width. It also asserts that an unpaid Ready order offers kitchen staff no action at all. The unit tests assert the same.

The manager view still shows Reject and Accept. The admin-shell suite confirms that kitchen staff see only Orders in the navigation.

Role assignments in the real database are unchanged: OWNER 1 and CUSTOMER 99.

## 13. Protected real business records unchanged

The real database (`caffino_grand`) was fingerprinted before and after Step 7. The two fingerprints are **identical**:

- **Customers:** 99, with the same fingerprint.
- **Owner:** 1 staff account, which is the Owner.
- **Order #28:** READY / PARTIALLY_REFUNDED / ₹80.00 refunded.
- **Payment history:** the orders, payments, transactions, refunds and webhooks fingerprints are unchanged.
- **Settings:** the settings fingerprint is unchanged.
- **Hours:** booking hours `5 08:00:00-16:00:00+1` (Friday 08:00–16:00, closes the next day); all business hours unchanged.
- **Audit rows:** 946.

Only `caffino_grand` remains; the test database was dropped.

## 14. Online ordering remains OFF

`accepting_orders` is `false` in the real database, both before and after. The test runs switched it on only inside the isolated database, and restored it there too.

## 15. No real Razorpay transactions or refunds

- **Payments in this step:** none. The test orders were pay-at-pickup, and the cash was recorded only in the isolated database.
- **Razorpay contact:** no Razorpay request was made, and the API log never mentions `api.razorpay.com`.
- **Live mode and refunds:** live Razorpay stays disabled, and no refund was attempted.
