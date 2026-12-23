# Phase 9.5 Step 9: Final Motion & Visual Polish

Date: 2026-11-14. Status: **complete, awaiting approval.**

## 1. Summary of changes

This step adds short, functional motion and makes interaction feedback consistent. It is presentation only: no features, pages, APIs, business rules, data, permissions or configuration changed.

Before this step, dialogs, drawers, the account menu and toasts appeared and disappeared instantly. The cart badge never reacted to "Add to Cart", and many links changed colour abruptly on hover. There was also a reduced-motion problem: looping animations (skeletons, spinners) were shortened to 0.01ms but kept looping, which can flicker.

| Area | Change |
|---|---|
| Dialogs and confirmations (`Modal`) | Fade and rise 8px in (200ms); fade out (150ms); the backdrop fades with them |
| Drawers (`Drawer`) | Fade and slide 24px in from their own edge (200ms); reverse on close (150ms) |
| Account and action menus (`Dropdown`) | Fade and drop 4px in (150ms) |
| Toasts | Fade and drop 8px in (200ms) |
| Cart count badge | One gentle pulse (250ms) when the count goes up; no pulse on page load |
| Food, category and account cards | Lift 2px with a deeper shadow on hover (mouse only) |
| Every link, button and `summary` | Colour, border, shadow and opacity changes ease over 150ms (one base rule) |
| Order tracking | Status timeline and hero colours ease (200ms) when a live status update arrives |
| Header navigation | Hovering a nav item shows a faint gold underline that becomes solid when active |
| Pressed states | Date, time-slot and pickup-time tiles, the side navigations and pagination now show a pressed state like the other controls |
| Disabled states | Disabled pagination buttons no longer show hover or pressed feedback |
| Reduced motion | No dialog, drawer, menu, toast, badge or lift motion at all. Loops run once instead of flickering. Skeletons rest as a cream block and the spinner as a still ring |

Motion rules, all in `globals.css`:

- **Durations:** 150ms for colour feedback and exits, 200ms for entrances, 250ms at most. A unit test enforces the 250ms cap.
- **Easing:** ease-out `cubic-bezier(0.2, 0, 0, 1)` on enter, ease-in on exit.
- **Libraries:** none added. Dialog motion uses native CSS (`@starting-style` with `transition-behavior: allow-discrete`). Browsers without it show and hide dialogs instantly, as before.
- **Kept as is:** colours, typography, component sizes and layouts. No new decorative animation, and nothing loops except loading indicators.

## 2. Exact files changed

All in `apps/web`. Nothing in `apps/api`, `designs/`, `e2e/fixtures.mjs`, migrations or configuration changed.

| File | Change |
|---|---|
| `src/app/globals.css` | Easing tokens; `toast-in`, `menu-in` and `badge-bump` keyframes; base-layer interaction transition for `a`, `button`, `summary`; `hover-lift` utility; dialog and drawer enter/exit (inside `prefers-reduced-motion: no-preference`); reduced-motion rule now also sets `animation-iteration-count: 1` and `scroll-behavior: auto` |
| `src/components/ui/Modal.tsx` | `data-motion="modal"` on `Modal`; `data-motion="drawer-right"` or `"drawer-left"` on `Drawer`; doc comments |
| `src/components/ui/Toast.tsx` | `motion-safe:animate-toast-in`; comment on why toasts leave instantly |
| `src/components/ui/Dropdown.tsx` | `motion-safe:animate-menu-in` |
| `src/components/ui/CountBadge.tsx` (new) | `CountBadge` moved here as a client component: pulses when the count rises after the page has loaded |
| `src/components/ui/Badge.tsx` | Re-exports `CountBadge` from the new file (import paths unchanged) |
| `src/components/ui/Pagination.tsx` | Hover and pressed only when enabled; not-allowed cursor when disabled |
| `src/components/food/FoodCard.tsx` | Grid card uses `hover-lift` |
| `src/components/food/CategoryCard.tsx` | Uses `hover-lift` |
| `src/app/account/AccountOverview.tsx` | Tiles use `hover-lift` |
| `src/app/orders/[orderNumber]/OrderTrackingView.tsx` | `transition-colors duration-200` on the hero, hero icon, timeline dots and connectors |
| `src/components/booking/DatePicker.tsx` | Hover and pressed only when enabled; pressed tint |
| `src/components/booking/TimeSlotPicker.tsx` | Pressed tint on available slots |
| `src/app/checkout/CheckoutView.tsx` | Pressed tint on pickup-time tiles and chips |
| `src/components/layout/CustomerHeader.tsx` | Hover preview of the nav underline |
| `src/components/layout/MobileNavigation.tsx` | Pressed state on drawer links |
| `src/components/account/AccountContext.tsx` | Pressed state on account side navigation |
| `src/components/menu/MenuBrowser.tsx` | Pressed state on category side navigation |
| `src/components/ui/motion-step9.test.tsx` (new) | 10 unit tests (section 6) |
| `e2e/motion-check.mjs` (new) | Motion probe; isolated database only (section 5) |
| `docs/PREMIUM-UI-UX-STEP-9-REPORT.md` (new) | This report |
| `docs/PREMIUM-UI-UX-AUDIT.md`, `docs/FRONTEND.md` | Step 9 status and notes |

## 3. Before/after screenshots

Folder: `docs/design/screenshots/phase-9.5-step-9/`.

| Change | Before (`before/`) | After (`motion/`) |
|---|---|---|
| Log-out confirmation opening (1440) | `logout-confirm-opening-1440.png`: fully shown at once | Same name: mid-transition, faded and 8px low over a fading backdrop |
| Customer menu drawer opening (390) | `customer-menu-drawer-opening-390.png`: fully shown at once | Same name: mid-slide from the right edge |
| Admin drawer opening (390) | `admin-drawer-opening-390.png` | Same name: mid-slide from the left edge |
| Account menu opening (1440) | `account-dropdown-opening-1440.png` | Same name: mid-fade |
| Food card hover (1440) | `food-card-hover-1440.png`: shadow only | Same name: the hovered card is 2px higher with a deeper shadow |

To catch the "after" frames, the probe slows animations tenfold through the DevTools protocol (`Animation.setPlaybackRate`). Static layouts did not change. The regression and sweep screenshots in `regression/` and `sweep/` show the settled screens.

## 4. Motion and interaction improvements

Measured in Edge (Chromium) by `e2e/motion-check.mjs`. It samples computed opacity, translate, scale and backdrop opacity on every animation frame (`motion/motion-report.json`, `before/motion-report.json`).

| Overlay | Before (Step 8 build) | After: enter | After: exit |
|---|---|---|---|
| Customer menu drawer (390) | Instant in, instant out | 201ms, from opacity 0 and 24px | 157ms |
| Admin drawer (390) | Instant | 204ms | 141ms |
| Log-out confirmation (1440) | Instant | 250ms (includes the menu click 50ms before) | 136ms |
| Account menu (1440) | Instant | 131ms | Instant (by design) |

| Interaction | Before | After |
|---|---|---|
| Food card hover | Shadow only, translate `none` | Shadow plus translate `0px -2px` |
| Cart badge after Add to Cart | Scale stays `none` | One pulse: 1 → 1.25 → 1 over 250ms |
| Cart badge on next page load | No pulse | No pulse (0 `badge-bump` animations recorded from document start) |

Design decisions:

- **Toasts and the account menu leave instantly.** A fading toast would keep a dismissed message in the live region and delay the next one. A closing menu returns focus to its button at once, so an exit fade would only lag behind.
- **Closing dialogs ignore clicks** (`pointer-events: none`) during their 150ms exit, so they never block the page behind.
- **The focus ring is not transitioned.** It still appears instantly, which the admin-shell and kitchen focus checks confirm.
- **The kitchen board itself gets no new motion.** Its dialogs share the 200ms modal transition, and the kitchen suite's own "no animation under reduced motion" check still passes.

## 5. Reduced-motion verification

| Check | Result |
|---|---|
| Motion probe with `prefers-reduced-motion: reduce`: customer drawer, admin drawer, log-out confirmation, account menu | Every frame at opacity 1 with no translate, both opening and closing |
| Food card hover with reduced motion | Shadow changes; translate stays `none` |
| Cart badge with reduced motion | No scale change |
| Sweep: 41 routes, with reduced motion | No running animation other than the excluded loading spinner; 0 findings |
| Kitchen suite: "reduced motion: no animation on the board" | Pass |
| Unit test | Dialog motion exists only inside `prefers-reduced-motion: no-preference`; the reduced rule sets `animation-iteration-count: 1` |

Previously, under reduced motion, skeletons and spinners looped every 0.01ms, which could flicker. Now they run once and rest: a cream skeleton block and a still spinner ring. Loading stays visible and is still announced through `aria-busy` and `role="status"`.

## 6. Accessibility verification

- **Full WCAG 2.2 AA sweep (`e2e/a11y-sweep.mjs`):** 0 findings. It covered 41 routes as guest, customer, manager and kitchen staff, at 9 widths each (360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920). The axe-core checks include contrast, names, labels, ARIA and target size.
- **25 dialog and drawer checks**, 5 of them correctly "not offered" for that role or record. Each confirms the dialog:
  - fits the viewport;
  - takes focus;
  - keeps Tab inside;
  - closes on Escape;
  - returns focus to its opener.

  The sweep reads the dialog 500ms after opening, after the 200ms entrance has settled.
- **15 form checks:** errors are linked to their fields, the first error gets focus and entered values are kept.
- **Keyboard focus:** the admin-shell (28) and kitchen (15) suites check the 2px focus ring colours, the skip link and focus inside dialogs. All pass.
- **New unit tests** (`motion-step9.test.tsx`, 10):
  - the motion guard;
  - loops stop under reduced motion;
  - the 250ms cap;
  - `data-motion` on the Modal and both drawer sides;
  - the toast and menu entrance classes;
  - the badge: no pulse on first render, a pulse on increase, no restart on decrease, a restart on each increase;
  - the food card lift;
  - disabled pagination with no hover.

## 7. Responsive verification

- **Responsive suite:** 150/150. No overflow on any route at any tested width, and no Content-Security-Policy violations.
- **Sweep:** overflow and clipped-text checks at all 9 widths, with 0 findings.
- **Drawers:** a drawer's 24px slide happens inside the top layer while the page is scroll-locked, so it causes no page overflow. The sweep confirms each drawer fits the viewport once open.

## 8. Complete test results

All browser suites ran one at a time on the isolated database `caffino_grand_e2e`, against a fresh production build, in Edge (Chromium).

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | Pass |
| ESLint (`src`, `e2e`) | Pass, 0 problems |
| Production build | Pass |
| Vitest | **216/216**, three runs in a row (206 existing + 10 new) |
| Motion probe (`--assert`) | Pass, 0 problems |
| website | 17/17 |
| auth | 14/14 |
| ordering | 13/13 |
| booking | 13/13 |
| party-hall | 12/12 |
| payments | 13/13 (fake Razorpay) |
| admin-shell | 28/28 |
| kitchen | 15/15 |
| responsive | 150/150 |
| Accessibility sweep (full) | 0 findings |

**Failures and reruns:**
- No test failed and no suite was rerun.
- No test, assertion, timeout or fixture was changed.
- The first motion-probe run stopped before measuring anything. My probe looked for one-tap "Add to Cart" on the Thali, but the Thali has portions ("Choose options"). I pointed the probe at the simple test dish (Lassi) and re-ran it. This was a mistake in my new script, not in the app.

**Not tested:**
- Firefox: not installed.
- Safari / WebKit: not part of the test setup.

Dialog motion relies on `@starting-style`. Browsers without it show and hide dialogs instantly, but that fallback was not observed in a real browser.

## 9. Database and production-safety verification

**Isolated test environment**
- The API ran on `caffino_grand_e2e` only: `pg_stat_activity` showed its connections to that database and none to `caffino_grand`.
- Fake Razorpay keys and a local base URL were used.
- The Step 5 fixture guard (`E2E_DB`) is unchanged and was used by every suite.

**Real database (`caffino_grand`)**
I fingerprinted it before the work and again after cleanup. The output is identical, line for line:

| Record | Value before and after |
|---|---|
| Customers | 99, fingerprint unchanged |
| Order #28 | `READY / PARTIALLY_REFUNDED / 80.00` |
| Orders, payments, transactions, refunds, webhooks | Fingerprints unchanged |
| Owner and staff | `1/1` |
| Business settings | Fingerprint unchanged |
| Friday booking hours | `5 08:00:00-16:00:00+1` (08:00–16:00, closing next day) |
| All business hours | Fingerprint unchanged |
| Audit rows | 947 |
| `accepting_orders` | `false`: online ordering remains OFF |

**Payments**
- The API log has 0 requests to `api.razorpay.com`.
- No real payment or refund was initiated, and live Razorpay remains disabled.

**Code and configuration**
- No changes to `apps/api`, migrations, `designs/`, `e2e/fixtures.mjs`, environment files or production configuration.
- No new npm dependency.

**Cleanup**
- Online ordering on the test database was restored to off by the suites.
- The web server and API were stopped, and `caffino_grand_e2e` was dropped. Only `caffino_grand` remains.

## 10. Deferred issues and known limitations

**Design decisions**
- **No toast exit animation,** for the live-region reason in section 4.
- **Raw skeleton sites** (P2-33): they already look and behave identically (cream with a pulse). Converting them to the `Skeleton` component would not change what users see, so I left them.

**Not tested**
- **Cross-browser:** Chromium only. Firefox and WebKit were not tested.
- **Screen readers:** no manual NVDA, JAWS or VoiceOver session. Screen-reader semantics are covered by axe and the unit tests only.

**Still open from earlier steps**
- The input border contrast (1.33:1) still needs designer sign-off.
- Content and business decisions P0-6 (policy text), P2-11 and P3-22 (price format) remain open.

**Not done (outside Step 9 scope)**
- Order urgency colours on the kitchen board: the thresholds are a business decision.
- Kitchen notes: they need an API change.

**Screenshots** (`docs/design/screenshots/phase-9.5-step-9/`)

| Folder | Contents |
|---|---|
| `before/` | 5 frames plus the motion report |
| `motion/` | 5 frames plus the motion report |
| `regression/` | admin-shell 15, auth 10, booking 14, kitchen 21, ordering 15, party-hall 12, payments 18, responsive 100, website 10 |
| `sweep/` | pages 82, dialogs 20, forms 15 |
