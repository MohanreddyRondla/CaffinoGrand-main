# Phase 9.5 Step 6: Admin Dashboard & Management UI Premium Refinement

Date: 2026-11-13. Status: **implementation complete, awaiting approval.** All browser suites pass on the isolated database. Ordering, payments and responsive were re-run on 2026-11-13 after a low-memory interruption (§9).

## 1. Summary

This step refines the presentation of the existing admin screens: Overview, Orders, Table bookings, Party hall, and Payments and refunds. It also re-checks navigation and permissions.

Nothing changed in the backend, API, database, permissions, workflow rules, payment or refund processing. No new figures or analytics were added. Kitchen notes and the Menu, Customers, Reports and Settings management screens were not built.

The main changes:

- **ReasonDialog:** one shared dialog now handles every action that needs a reason.
- **Confirmations:** destructive or irreversible actions ask before they act. These are Pause orders, Complete booking and No-show.
- **Overview:** the page now says plainly that its figures are not connected. It shows no estimated numbers.
- **Table bookings:** the table now has a readable guest column, and special requests are highlighted.
- **Party hall:** the screen has one status vocabulary, a highlighted selected row and a single "next step" action.
- **Payments:** failed refunds are explained in plain words. Razorpay's technical detail and the webhook deliveries are behind disclosures.

## 2. Audit findings addressed

| ID | Finding | Result |
|---|---|---|
| P1-3 | Admin money not in Inter / tabular | Resolved for admin (order cards, order drawer, payment amounts, quotation figures) |
| P1-15 | Bookings table guest column too narrow; column order differs from design | Resolved: Time, Guest, Guests, Seating, Status; guest column min width |
| P1-16 | Overview shows "—" without explanation | Resolved: info alert, "Not connected yet" on each card, panels link to the working screens |
| P2-22 | Irreversible actions without confirmation | Resolved: Pause orders, Complete booking, No-show ask first; Resume does not |
| P2-24 | Special request hard to see | Resolved: highlighted "Request: …" note |
| P2-26 | Party hall hierarchy, selected row, labels | Resolved: one primary next-step button, closing actions below a divider, row highlight, "Quotation sent" / "New" wording |
| P2-28 | Raw provider errors shown to staff | Resolved: plain sentence; detail under "Technical details" |
| P2-29 | Payments table cramped with panel open | Resolved: Method / Created hidden while panel is open |
| P2-30 | Refund dialog dismissible while sending | Resolved: `dismissible={!busy}` |
| P2-31 | Five different reason dialogs | Resolved: shared `ReasonDialog` |
| P2-37 | Overview has no Party hall panel | Resolved (shown only with `party_hall.view`) |
| P3-14 | Orders board details | Resolved: Inter column titles, reject reason resets, picked-up cards drop the arrival note, drawer error has "Try again" |
| P3-15 | Bookings details | Partly resolved: smaller walk-in button, dialog busy state scoped. Capacity list and drawer Cancel arrow unchanged |
| P3-16 | Party hall details | Resolved: no duplicate heading in drawer, sticky panel scrolls, "Hall setup" button in banner, specific confirm labels |
| P3-17 | Payments details | Resolved: "Needs check" badge, check result shown as information, `?payment=` cleared on close, loading/error states |

These findings were deferred. Each would need behaviour or features outside this step:

- **P2-19:** choosing the landing page after login. This touches the sign-in flow.
- **P2-25:** an unsaved-changes warning in the setup drawers.
- **P2-27:** opening a specific order from Payments. This needs a new order view.
- **P3-13:** counts in the top-bar meta. These would need new data.
- **P3-23:** consistent refresh behaviour.
- **Kitchen items:** planned for Step 7.
- **Dialog title typography:** a global Modal change, left for a later pass.

## 3. Routes and components

| Route | Component(s) changed |
|---|---|
| `/admin` | `app/admin/page.tsx`, `components/admin/AdminParts.tsx` (StatCard) |
| `/admin/orders` | `app/admin/orders/OrdersBoard.tsx` |
| `/admin/bookings` | `app/admin/bookings/BookingsBoard.tsx` |
| `/admin/party-hall` | `app/admin/party-hall/EnquiriesBoard.tsx`, `EnquiryPanel.tsx`, `lib/status.ts` |
| `/admin/payments` | `app/admin/payments/PaymentsBoard.tsx`, `PaymentPanel.tsx` |
| shared | `components/ui/ReasonDialog.tsx` (new), `components/admin/DataTable.tsx` (`isSelected`) |

Navigation and permissions were not changed. The admin-shell suite re-verified them on the isolated database (28/28): sidebar, mobile drawer, "coming soon" screens, not-found, skip link, user menu, logout dialog and the kitchen-staff drawer. The Overview panels and links show only for sections the staff member may open; a unit test covers this.

## 4. Files

All paths are under `apps/web/`.

**Changed:**
- `src/app/admin/page.tsx`
- `src/app/admin/orders/OrdersBoard.tsx`
- `src/app/admin/bookings/BookingsBoard.tsx`
- `src/app/admin/party-hall/EnquiriesBoard.tsx`
- `src/app/admin/party-hall/EnquiryPanel.tsx`
- `src/app/admin/payments/PaymentPanel.tsx`
- `src/app/admin/payments/PaymentsBoard.tsx`
- `src/components/admin/AdminParts.tsx`
- `src/components/admin/DataTable.tsx`
- `src/lib/status.ts`

**Added:**
- `src/components/ui/ReasonDialog.tsx`
- `src/components/admin/admin-refinements.test.tsx`

**E2E updates.** Only selectors and flow steps changed for the new dialogs. No assertion was weakened and no timeout was raised.
- `e2e/booking.mjs`: after "Complete", the test confirms with "Complete booking".
- `e2e/party-hall.mjs`: the lost-dialog button is now "Mark as lost" (it was "Confirm").

**Docs:**
- `docs/FRONTEND.md`: new Step 6 section, and ReasonDialog added to the component list.
- `docs/PREMIUM-UI-UX-AUDIT.md`: resolved items marked, and a Step 6 status paragraph.
- This report.

Not touched: `designs/`, the backend, migrations, `.env` files and infrastructure. `e2e/fixtures.mjs` (the E2E_DB guard) is also unchanged.

## 5. Desktop and mobile results

- **Desktop (1440):**
  - The Overview shows the info alert, four cards marked "Not connected yet", and the Live orders, Today's bookings and Party hall panels.
  - The bookings table has a readable guest column.
  - The Party hall and Payments side panels scroll on their own, and the selected row is highlighted.
  - The Payments table drops Method and Created while the panel is open.
- **1024 and 768:** the admin-shell suite captured the shell at both widths. The layouts collapse cleanly.
- **Mobile (390):**
  - The admin bar and drawer work.
  - Bookings render as cards with the request note.
  - The Party hall panel opens in a drawer without a duplicate heading.
  - The payments list was captured (`payments/09b-admin-payments-mobile.png`).
- **Automated overflow check:** the responsive suite passed 144/144 page × width checks (360–1920 px) with no horizontal overflow and no Content-Security-Policy violations.

## 6. Accessibility

- **ReasonDialog:**
  - The field is labelled.
  - The error is linked through `aria-describedby`.
  - Focus stays in the native `<dialog>`.
  - The dialog cannot be closed while busy.
- **Confirmations:** they use the existing ConfirmDialog, including its 800 ms double-click guard.
- **Selected rows:** these have `data-selected` and a highlight. The "Open" buttons expose `aria-pressed`.
- **Empty StatCards:** these show "—" to sighted users and announce "Not available" to screen readers.
- **Disclosures:** they use native `<details>`/`<summary>`, so they work with the keyboard and are announced.
- **Headings:** the Party hall drawer no longer repeats its heading; the panel heading is screen-reader-only inside the drawer. The kitchen greeting uses heading level 2 under the page h1.
- **Loading:** loading states use skeletons plus a `role="status"` text.

## 7. Screenshots

All screenshots are in `docs/design/screenshots/phase-9.5-step-6/`. Every one was taken on the isolated test database.

- `admin-shell/` (15): overview, sidebar navigation, coming soon (390/768/1024/1440), not found, skip-link and sidebar focus, user menu, logout dialog, mobile bar and drawer, kitchen-staff drawer.
- `booking/` (14): customer booking states, admin needs-approval, tomorrow, walk-in drawer, today with a completed booking, setup drawer, admin mobile, customer mobile.
- `party-hall/` (12): closed and form states, enquiry sent, quote dialog, partial advance, confirmed, lost filter, hall setup, admin mobile, customer mobile.
- `payments/` (18, from the complete re-run): pay online, test checkout stand-in, failed and retry, paid (desktop and mobile), payments list, payment detail, refund dialog, refunded, payments mobile, customer refund, reconciliation.
- `ordering/` (15, from the complete re-run): cart, checkout, tracking, kitchen board (new, ready, picked up, kitchen staff), wrong hand-over code, empty cart. The failure shots from the interrupted run were removed.
- `responsive/` (96): every checked page at each width.

## 8. Exact test results

| Check | Result |
|---|---|
| `tsc --noEmit` | pass |
| ESLint (src + e2e) | pass, 0 warnings |
| Vitest | **194/194** passed, on three consecutive runs (includes 9 new tests in `admin-refinements.test.tsx`) |
| `next build` (production) | pass |
| E2E admin-shell (isolated DB) | **28/28** |
| E2E booking (isolated DB) | **13/13** |
| E2E party-hall (isolated DB) | **12/12** |
| E2E ordering (isolated DB, re-run) | **13/13** |
| E2E payments (isolated DB, re-run) | **13/13** |
| E2E responsive (isolated DB, re-run) | **144/144**: no overflow at 360–1920 px; no CSP violations |

Every browser run used:
- the separate database `caffino_grand_e2e`, with the API started against it;
- the E2E_DB guard, which refuses to run if the database is unset or is `caffino_grand`;
- the fake Razorpay stand-in at `127.0.0.1:4010`, with fake test keys.

## 9. Tests not run, with reasons

None. All suites now pass.

The first attempt at ordering, payments and responsive was interrupted when free memory fell to 14–66 MB. An orphaned `grep.exe` left over from earlier in the session was holding about 732 MB. With approval, I killed it and re-ran the three suites on a fresh isolated database (`caffino_grand_e2e`). The API was confirmed connected only to that database, and the fake Razorpay ran on :4010. The suites passed 13/13, 13/13 and 144/144. No timeout was raised and no assertion was changed for the re-run. The isolated database was dropped afterwards.

## 10. Remaining issues

- The deferred findings are listed in §2: P2-19, P2-25, P2-27, P3-13, P3-23, the kitchen items (Step 7) and dialog title typography.
- P3-15 is only partly done: the capacity list and the drawer Cancel arrow are unchanged.
- The Overview figures stay "Not connected yet" until a future dashboard feature connects them.
- The Razorpay full-refund issue from earlier is unchanged and still documented. No refund was attempted.

## 11. Backend, API, database, permissions and rules unchanged

- **Code:** only frontend files under `apps/web/src` and two e2e selector files changed.
- **Backend and data:** no backend code, migrations, schemas, APIs or business data were modified.
- **Access:** authentication, sessions, roles and permissions are untouched. Permission checks in the UI use the existing `hasPermission` and `visibleAdminNav`.
- **Rules:** order, booking, Party hall, payment and refund rules are the same. Only the dialogs that ask before an action changed.

## 12. Order #28 and protected records unchanged

I fingerprinted the real database (`caffino_grand`) before and after the step, and again before and after the re-run. Every comparison is **identical**:

- **Customers:** 99, with the same fingerprint.
- **Order #28:** READY / PARTIALLY_REFUNDED / ₹80.00 refunded.
- **Payment history:** the orders, payments, transactions, refunds and webhooks fingerprints are unchanged.
- **Settings:** the settings and all-business-hours fingerprints are unchanged.
- **Staff:** 1 staff account, which is the Owner.
- **Audit rows:** 946.

The isolated database `caffino_grand_e2e` was dropped afterwards; only `caffino_grand` remains.

## 13. Friday hours unchanged

Booking hours in the real database are still `5 08:00:00-16:00:00+1`: Friday 08:00–16:00, closing the next day. They are identical before and after.

## 14. Online ordering OFF

`accepting_orders` is `false` in the real database, both before and after.

## 15. No real Razorpay

- **Which Razorpay:** all payment flows used the local fake Razorpay at `http://127.0.0.1:4010`, with fake test keys.
- **API log:** it never mentions `api.razorpay.com`.
- **Live mode and refunds:** live Razorpay stays disabled. No real payment or refund request was made.
