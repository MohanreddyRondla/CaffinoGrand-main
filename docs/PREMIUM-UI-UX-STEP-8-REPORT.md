# Phase 9.5 Step 8: Responsive & Accessibility Final Refinement

Date: 2026-11-13. Status: **complete, awaiting approval.** Every browser suite passes on an isolated test database. The final accessibility sweep reports **0 findings** across 41 routes at 9 widths.

## 1. Summary

I added an automated WCAG 2.2 AA sweep, `e2e/a11y-sweep.mjs`. It checks every customer, admin and kitchen route at 360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px. The routes are opened signed out, as a customer (with a real order, table booking and Party Hall enquiry), as a manager and as kitchen staff. It also checks 25 dialog and drawer cases and 15 form cases.

| Sweep | Findings |
|---|---|
| First run (390 and 1440px only) | **123** findings in 72 groups. Some came from my own detector, which I then corrected |
| Second run | 9 |
| First full run | 13: one real overflow at 1024px with a customer signed in |
| Final run | **0** |

Everything fixed is presentation or accessibility only. There are no new features, workflows, API calls or permission changes.

## 2. Audit findings addressed

| ID | Result |
|---|---|
| P0-2 Text contrast | Resolved in Step 1. **Verified:** axe found 0 contrast failures on every route at every width (after the placeholder fix below) |
| P0-3 Focus rings | Resolved in Step 1. **Verified:** keyboard focus-ring checks in the admin shell, kitchen and sweep |
| P2-15 Customer chip and small-button targets (33/35px) | **Resolved.** Their look is unchanged; an invisible `::before` makes the tap area 44px |
| P3-12 Staff login fields | **Partly resolved.** The form now uses the shared `Input`: labels, required markers and errors linked to their field. Show-password is new functionality and was not added |
| New, found by the sweep | Accessible names, description-list markup, placeholder contrast, read-only drawer scrolling, focus on the first form error, header overflow at 1024px. Details in §5 and §6 |

## 3. Routes and components inspected

- **Customer, signed out (16 routes):**
  - `/`, `/menu`, `/menu/[category]`, `/menu/item/[slug]`
  - `/about`, `/contact`, `/privacy`, `/terms`, `/refund-policy`
  - `/book-a-table`, `/party-hall`
  - `/login`, `/admin/login`, `/unauthorized`, the 404 page, `/cart`
- **Customer, signed in (13 routes):**
  - `/account` and its sub-pages: profile, addresses, orders, bookings, settings
  - `/cart`, `/checkout`
  - `/orders/[n]`, `/bookings/[n]`, `/party-hall/enquiries/[n]`
  - `/book-a-table`, `/party-hall`
- **Manager (10 routes):**
  - Overview, Orders, Table bookings, Party hall, Payments
  - The Menu, Customers, Reports and Settings placeholders
  - The admin 404 page
- **Kitchen staff (2 routes):** `/admin/orders`, `/admin`.
- **Dialogs and drawers:**
  - Customer side: the customer mobile menu, cancel order, cancel booking.
  - Admin side: the admin drawer and account menu, the order drawer, reject order, the walk-in drawer, booking setup, the enquiry panel, hall setup.
  - Covered by their own suites: the logout dialog (admin shell) and the hand-over dialog (kitchen).
- **Forms:**
  - Customer side: customer login, checkout, Party Hall enquiry, profile, address.
  - Admin side: staff login, walk-in booking.
- **Shared components:** Button, Chip, Input / Field, Modal / Drawer, FoodCard, FoodImage, CustomerHeader, AdminHeader, SearchFilter, MenuBrowser.

## 4. Files created, modified or removed

All paths are under `apps/web/`.

**Created:**
- `e2e/a11y-sweep.mjs`: the sweep. It runs only on an isolated database (the existing `E2E_DB` guard) and uses `axe-core`, which was already in `node_modules`, so no dependency was added.
- `src/components/ui/a11y-step8.test.tsx`: 6 tests.

**Modified:**
- Shared UI:
  - `src/components/ui/Button.tsx`: 44px tap area for `sm`.
  - `src/components/ui/Choice.tsx`: 44px tap area for `Chip`.
  - `src/components/ui/Field.tsx`: `Input` passes an outside `aria-describedby` through when it has no error or hint of its own.
  - `src/components/ui/Modal.tsx`: the drawer body becomes a focusable region when it is read-only and scrolls.
- Headers and shared lists:
  - `src/components/layout/CustomerHeader.tsx`: account link name; name shown from 1280px.
  - `src/components/admin/AdminHeader.tsx`: initials drawn with CSS.
  - `src/components/admin/SearchFilter.tsx`, `src/components/menu/MenuBrowser.tsx`: 6px padding so the larger tap areas fit inside horizontally scrolling chip rows.
- Food and staff login:
  - `src/components/food/FoodCard.tsx`: button names.
  - `src/components/food/FoodImage.tsx`: placeholder contrast.
  - `src/components/auth/StaffLoginForm.tsx`: shared fields, linked errors, focus.
- Customer pages (description-list markup):
  - `src/app/orders/[orderNumber]/OrderTrackingView.tsx`
  - `src/app/party-hall/PartyHallView.tsx`
- Forms that now focus the first error. Validation rules are unchanged:
  - `src/app/account/addresses/AddressesView.tsx`
  - `src/app/account/profile/ProfileView.tsx`
  - `src/app/admin/bookings/NewBookingDrawer.tsx`
  - `src/app/admin/bookings/SetupDrawer.tsx`
  - `src/app/admin/payments/PaymentPanel.tsx`
  - `src/app/admin/party-hall/EnquiryPanel.tsx`
  - `src/app/admin/party-hall/HallSetupDrawer.tsx`
- Tests (selector updates for the new accessible names; no assertion weakened):
  - `src/components/food/food.test.tsx`
  - `src/components/layout/layout.test.tsx`

**Docs:**
- `docs/FRONTEND.md`: Step 8 section.
- `docs/PREMIUM-UI-UX-AUDIT.md`: statuses.
- This report.

**Removed:** nothing.

**Not touched:** `apps/api`, `designs/`, `e2e/fixtures.mjs` and the earlier test fixes.

## 5. Responsive issues fixed

| Issue | Where | Fix |
|---|---|---|
| Page 11px wider than the screen at 1024px when a customer is signed in: the account name and main nav did not both fit | Every customer page, signed in | The name next to the account icon shows from 1280px. The link's accessible name still includes it |
| Chip rows: a larger tap area would add a scrollbar | Menu filters, admin search filters | 6px vertical padding on the scrolling row |
| Read-only drawer could not be scrolled from the keyboard | Hall setup for managers (fields disabled; only the Owner edits) | The body becomes a focusable, labelled region only when it scrolls and contains nothing focusable |

The only overflow found at any of the 9 widths was the signed-in header at 1024px, and it is fixed. All 25 dialog checks (customer, admin and kitchen) found nothing outside the screen at 390, 1024 and 1440px.

## 6. Accessibility improvements

- **Accessible names now contain the visible text (WCAG 2.5.3):**
  - Food cards: "Add to Cart: <dish>", "Added: …", "Unavailable: …". Previously the name was "Add <dish> to cart" while the button read "Add to Cart".
  - Customer header: "<name>, my account". It was "My account (<name>)", which axe rejects.
  - Admin account button: the hidden initials were counted as visible text. They are now drawn with CSS, so the name "Account menu for <name>" contains the visible name.
- **Markup:** description lists now hold only `<dt>`/`<dd>` groups, with the icon inside the `<dt>`. This applies to the order-tracking pickup details and the Party Hall facts.
- **Forms:**
  - After a failed submit, focus moves to the first problem in 7 more forms (§4), the same as checkout, booking and Party Hall already did.
  - Staff sign-in:
    - A missing email or password shows its own linked error, and focus moves to it.
    - A rejected sign-in is announced (`role="alert"`) and linked to the password field, which gets focus.
    - The email entered is kept.
- **Targets:** customer chips and small buttons now have 44px tap areas. Kitchen tabs (44px) and actions (48px) are from Step 7.
- **Read-only drawers:** keyboard scrolling, as described in §5.

## 7. Contrast verification results

- **Method:** axe `color-contrast` (WCAG 1.4.3, 4.5:1 for normal text and 3:1 for large text) on every route at every width, signed out and signed in, including dialogs.
- **Result:** **0 failures** after one fix. The unavailable-dish placeholder was faded to 1.93:1; it now uses `ink-soft` on cream, about 6.9:1, and only real photos fade.
- **Token ratios** (from Step 1, recorded in `globals.css`):

  | Token | Ratio |
  |---|---|
  | `muted` | 4.52–5.37:1 on every surface |
  | `warning-ink` | 4.98:1 |
  | `success-ink` | 5.24:1 |
  | Focus ring: deep green on light | 12.54:1 |
  | Focus ring: gold on green | 8.46:1 |

- **Documented exceptions:**
  1. **Input border `#E5DFD4`, 1.33:1 on white** (WCAG 1.4.11 asks for 3:1). This is the approved spec colour, and Step 1 marked it **pending designer sign-off** (`DESIGN-FOUNDATION.md` §4). I did not change it. Fields still have a visible label, a 2px green focus border plus ring, and a red error border with a message.
  2. **Disabled controls**, such as unavailable portions and add-ons, stay faded. WCAG exempts inactive components.

## 8. Keyboard and screen-reader verification

- **Every route:** axe checks headings, landmarks, labels, table headers, dialog names, ARIA validity and image alt text. The final run found 0 issues.
- **Dialogs and drawers (25 checks):**
  - Each has a name, and focus moves inside when it opens.
  - Tabbing 25 times keeps focus inside, apart from the browser's own address-bar stop, and never sticks on one control.
  - Escape closes it, and focus returns to the control that opened it.
  - The logout and hand-over dialogs are covered by the admin-shell and kitchen suites.
- **Forms (15 checks):**
  - Each error is linked through `aria-describedby`.
  - Every invalid field has a label.
  - The first error is focused and scrolled into view, and entered values are kept.
- **Existing suites:**
  - The skip link and focus rings on light and dark surfaces (admin shell).
  - The kitchen keyboard flow: Tab to Accept, then Enter.
  - Status and loading announcements on the boards.
- **Not tested:** I did not run a real screen reader such as NVDA, JAWS or VoiceOver. The checks are automated (axe and the accessibility tree), plus scripted keyboard tests.

## 9. Reduced-motion verification

- **What was checked:** each of the 41 routes was loaded with `prefers-reduced-motion: reduce` emulated, and every visible element was checked for running animations. Nothing animates except the loading spinner, which the guard deliberately keeps.
- **How:** the global guard in `globals.css` cuts animation and transition durations to 0.01ms.
- **Kitchen board:** confirmed separately by its own suite.
- **Nothing added:** no new animation was introduced.

## 10. Browser and viewport coverage

| Browser | Engine | Coverage |
|---|---|---|
| Microsoft Edge 157 | Chromium | Every suite and the sweep, through the DevTools protocol (the project's existing test setup) |
| Google Chrome | Chromium | Installed but not run separately. It is the same engine as Edge |
| Firefox | Gecko | **Not tested**: not installed |
| Safari / WebKit | WebKit | **Not tested**: not part of the project's test setup |

- **Viewports:** 360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px in the sweep. The responsive suite covers 360, 390, 768, 1024, 1440 and 1920px.
- **Browser-specific issues:** none found in Chromium. I can't make claims for other engines.

## 11. Exact test results

| Check | Result |
|---|---|
| TypeScript | pass |
| ESLint (src + e2e) | pass, 0 warnings |
| Production build | pass |
| Vitest | **206/206**, three consecutive runs (6 new) |
| Accessibility sweep (new, 9 widths) | **0 findings**: 41 routes, 25 dialog checks, 15 form checks |
| Customer website (`website.mjs`) | **17/17** (second run, see below) |
| Authentication (`auth-flow.mjs`) | **14/14** |
| Ordering | **13/13** |
| Table booking | **13/13** |
| Party Hall | **12/12** |
| Payments (fake Razorpay) | **13/13** (second run, see below) |
| Admin shell and permissions | **28/28** |
| Kitchen board | **15/15** |
| Responsive | **150/150**: no overflow, no CSP violations |

**First-run failures, both caused by my new sweep's test data and not by the app:**

1. **Payments stopped at 11/13.** The sweep's cleanup missed its own Party Hall enquiries. It matched phones as 10 digits, but they are stored as `+91…`. The payments suite then opened the wrong enquiry. I fixed the sweep, and the final sweep left 0 records behind.
2. **Website failed at check 7.** The test database had online ordering left ON after two sweep runs overlapped when the session resumed. I reset that flag in the test database only.

Both suites then passed unchanged. No assertion was weakened and no timeout was raised.

**Database isolation:**
- A fresh `caffino_grand_e2e` database was created.
- `pg_stat_activity` showed the API connected only to it.
- The fixture guard refuses `caffino_grand`.
- The fake Razorpay ran on port 4010, and the API log never mentions `api.razorpay.com`.
- The servers were stopped and the test database dropped afterwards.

## 12. Tests not run and reasons

- **Non-Chromium browsers:** Firefox isn't installed, and WebKit isn't in the project's test setup (§10).
- **Manual screen-reader testing:** this needs a person using NVDA, JAWS or VoiceOver.
- **`e2e/csp-razorpay.mjs` and `e2e/screenshots.mjs`:** these were not part of the requested set. The second one needs the dev server.

## 13. Remaining issues and deferred findings

- **Input border contrast:** designer sign-off (§7).
- **P2-16, dialog and drawer motion:** new decorative animation, so out of scope.
- **P3-12, show-password:** new functionality.
- **Business and content decisions:**
  - P0-6: the policy text, which the owner must supply.
  - P2-11: typography sign-off.
  - P3-22: price format.
- **Out of scope for this step:**
  - From Step 6: P2-19, P2-25, P2-27, P3-13 and P3-23.
  - From Step 7: P1-18 urgency colours, P1-19 notes on cards (API change) and P2-23 the new-order sound.
- **Smaller presentation items not taken on:** P3-2, P3-4, P3-11, P3-18, P3-19 and P3-24.

## 14. Screenshots

All screenshots are in `docs/design/screenshots/phase-9.5-step-8/`, captured on the isolated test database.

- **`pages/` (88):** every route at 390px (full page) and 1440px.
  - Customer website, menu, item, checkout, table booking, Party Hall, tracking and account pages.
  - Admin Overview, Orders, Bookings, Party hall, Payments and placeholders.
  - The kitchen board.
  - Names look like `customer-checkout@390.png` and `manager-admin_payments@1440.png`.
- **`dialogs/` (20):** the customer menu, cancel order, the admin drawer, account menu, order drawer, reject order, walk-in, enquiry panel and hall setup, at 390, 1024 and 1440px.
- **`forms/` (15):** each form's error state after an empty or invalid submit.
- **`regression/`:** output from every regression suite (website, auth, ordering, booking, Party Hall, payments, admin shell, kitchen, responsive).
- **`sweep-findings.json`:** the final sweep's findings list, which is empty.

## 15. Backend, APIs, database and business rules not changed

- **Files changed:** only `apps/web` frontend files, tests and docs (§4). Nothing under `apps/api`, migrations, configuration, `.env` files or `designs/` was modified.
- **Validation and payloads:** validation rules, messages, API calls and payloads are unchanged. The form changes only move focus and link messages.

## 16. All role permissions unchanged

- **No permission logic touched:** no permission checks, roles or navigation filters were changed.
- **Suites:**
  - The admin-shell suite (28/28) confirms each role's sidebar and drawer, and that kitchen staff are redirected to `/unauthorized`.
  - The kitchen suite (15/15) confirms kitchen staff never see Reject, Collect or Pause.
  - The ordering suite confirms the kitchen view's limits.
- **Real database:** role assignments are unchanged, OWNER 1 and CUSTOMER 99.

## 17. Protected real business records unchanged

The real database (`caffino_grand`) was fingerprinted at the start of Step 8 and again at the end. The two fingerprints are **identical**:

- **Customers:** 99, with the same fingerprint.
- **Order #28:** READY / PARTIALLY_REFUNDED / ₹80.00 refunded.
- **Payment history:** the orders, payments, transactions, refunds and webhooks fingerprints are unchanged.
- **Settings:** the settings and business-hours fingerprints are unchanged.
- **Hours:** booking hours `5 08:00:00-16:00:00+1` (Friday 08:00–16:00, closes the next day).
- **Staff:** 1 account, which is the Owner.
- **Audit rows:** 947.

On audit rows: the Step 7 end state was 946. The one new row is a `staff.login` from your own sign-in while viewing the UI between steps, before Step 8 began. Nothing in Step 8 added to it.

## 18. Online ordering remains OFF

`accepting_orders` is `false` in the real database, both before and after. The test runs switched it on only inside the isolated database.

## 19. No real Razorpay transactions or refunds

- **Which Razorpay:** payment tests used the local fake Razorpay on 127.0.0.1:4010, with fake test keys.
- **API log:** it never mentions `api.razorpay.com`.
- **Live mode and refunds:** live Razorpay stays disabled. No real payment or refund was attempted.
