# Admin Dashboard Enhancement: Premium Experience

Date: 2026-11-14. Status: **implemented; browser regression incomplete** (see section 4). Awaiting your review.

Frontend only: no backend, API, database schema, business logic, permission or route changed. No mock or invented figures: the four KPI cards still show "Not connected yet", because the API has no dashboard summary yet.

## 1. Improvements made

**Sidebar**
- It was already full viewport height and sticky; this was verified at 1024–1920 and while scrolling a 600px-tall window.
- New: a 4px gold indicator at the sidebar edge grows beside the active section and shrinks from the previous one (200ms).
- On hover, the link icon nudges 2px right; the hover and active colours ease over 200ms.
- Links are 2px further apart.
- The same links and the same permission filtering apply in the tablet and phone drawer.
- Routes unchanged: all nine links were checked.

**Header**
- The Overview date line has a small green calendar icon.
- In the user menu, the avatar gets a soft ring on hover, the trigger stays tinted while the menu is open, and the chevron turns over when it opens.
- Still minimal: title, date and user menu.

**KPI cards**
- The label sits top-left and the icon in a soft green chip top-right.
- Values sit at the bottom, so they line up across a row.
- The disconnected state is a quiet grey "—" with a neutral "• Not connected yet" tag; screen readers hear "Not available".
- The loading state (skeleton) is kept.
- Each card is now a link to the screen behind its figure, only when the staff member may open it:

  | Card | Opens |
  |---|---|
  | Today's orders | Orders board |
  | Revenue today | Payments |
  | Table bookings today | Table bookings |
  | Open party enquiries | Party hall |

- On hover a linked card lifts 2px with a green-tinted border.
- **Value animation, ready for real data:** when a real number is passed, it counts up over 250ms. It is instant with reduced motion, and screen readers hear only the final value (`ui/AnimatedNumber.tsx`). Nothing passes a number today.
- Phones: two cards per row, with slightly tighter padding.

**Main sections**
- Before, the "Live orders" panel stretched into a tall empty box beside two stacked panels.
- Now Live orders, Today's bookings and Party hall enquiries are three equal panels: one row on desktop, 2 + 1 on tablet, stacked on phones.
- The empty states are compact: an icon, an Inter title (the approved admin typography; it was Playfair before) and the description.
- Each panel has **one** clear action button, aligned across the row. The duplicate header links ("Orders board", "Bookings", "Enquiries") were removed; they went to the same pages as the buttons.
- Wording is unchanged.

**Animation system** (all in `globals.css`; no library added)

| Animation | Detail |
|---|---|
| Page entrance | The notice, cards and panels fade and rise 8px in (200ms), staggered 30ms apart; everything is in place in about a third of a second |
| Empty-state icons | Settle in once from 85% (250ms); no loop |
| Sidebar active indicator | As above |
| Card hover | Elevation |
| Buttons, dropdowns and modals | Hover and press feedback and transitions from Step 9, unchanged |
| Reduced motion | None of it. Verified: nothing animates or fades on the Overview |

## 2. Files changed (all in `apps/web`)

| File | Change |
|---|---|
| `src/app/admin/page.tsx` | New Overview layout: date icon, linked KPI cards, three equal panels with `PanelEmpty`, staggered entrance |
| `src/components/admin/AdminParts.tsx` | `StatCard` redesign (icon chip, aligned value, status tag, optional link, count-up, stagger); new `PanelEmpty`; `AdminPanel` takes `stagger` and a flexible body |
| `src/components/admin/AdminSidebar.tsx` | Edge indicator, icon nudge, spacing |
| `src/components/admin/AdminHeader.tsx` | User-menu trigger: open tint, avatar ring, turning chevron |
| `src/components/ui/AnimatedNumber.tsx` (new) | Count-up for real figures (250ms; reduced-motion aware; final value for screen readers) |
| `src/app/globals.css` | `rise-in` and `pop-in` keyframes, `stagger` utility |
| `src/components/admin/dashboard.test.tsx` (new) | 8 unit tests |
| `e2e/dashboard-check.mjs` (new) | Dashboard browser check (isolated database only) |

Not changed: `apps/api`, migrations, `designs/`, `e2e/fixtures.mjs` and all existing tests.

## 3. Before and after screenshots

Folder: `docs/design/screenshots/dashboard-enhancement/`.

**`before/` and `after/`:** `overview-<width>.png` at 360, 390, 430, 768, 1024, 1280, 1440 and 1920, plus:
- `sidebar-sticky-scrolled-1280x600.png`;
- `sidebar-hover-1440.png`;
- `kpi-hover-1440.png`;
- `user-menu-1440.png`;
- `mobile-drawer-390.png`;
- `kitchen-staff-overview-1440.png`.

## 4. Tests executed

| Check | Result |
|---|---|
| TypeScript | Pass |
| ESLint (`src`, `e2e`) | Pass, 0 problems |
| Production build | Pass |
| Vitest | **224/224**, three runs in a row (216 existing + 8 new) |
| Dashboard check (`e2e/dashboard-check.mjs --assert`) | **Pass** (see below) |
| Auth | 14/14 |
| Ordering | 13/13 |
| Booking | 13/13 |
| Party hall | 12/12 |
| Payments | 13/13 |
| Admin shell | 28/28 |
| Kitchen | 15/15 |
| Responsive | 150/150 |
| **Website** | **6 checks passed, then FAILED**: "Add to Cart should be disabled while online ordering is switched off". Not caused by this change; see below |
| **Accessibility sweep** | **Incomplete:** 16 of 41 routes swept, **0 findings**, then stopped |
| **Motion check** | **Incomplete:** the checks that ran passed (drawer motion, card hover, badge pulse, reduced motion), then stopped |

**What the dashboard check verified**
- No horizontal overflow at 8 widths.
- Four KPI cards with four "Not connected yet" labels and no figures.
- The sidebar is full height at 1024 and above, and stays in place while scrolling.
- All nine sidebar links navigate and mark themselves current.
- The user menu opens; Escape closes it and returns focus.
- The phone drawer lists all nine sections.
- Reduced motion: nothing animates or fades. Normal motion: the entrance runs.
- Kitchen staff see only Orders.

**Why the run is incomplete:** Claude Code stopped the background run because the computer was critically low on memory. This is not a test failure. Per that notice, I did not restart it on my own.

**Why the website check failed:**
- At 10:42, while my test servers were on ports 3000 and 8080, the test API received a real "resume online ordering" request from a signed-in staff browser session. The real and test APIs share the same Redis session store, so the existing login worked there too.
- That turned online ordering on in the **test** database, and the website suite then found Add to Cart enabled.
- The API log confirms it: an `ordering.resumed` request at 10:42:09, whose audit entry was rejected because that staff account does not exist in the test database.
- Your real database was not affected; see section 6.
- The dashboard change does not touch the menu, item pages or ordering. The same check passed in Steps 8, 9 and 10.

**To finish verification:**
1. Close any browser tab on localhost:3000 while the tests run.
2. Re-run the website suite, the full sweep and the motion check, when memory allows.

## 5. Remaining issues

| Issue | Severity |
|---|---|
| Website suite, sweep (25 routes) and motion check must be re-run to complete verification (section 4) | Required before sign-off |
| **Test-isolation gap:** the test API shares the Redis session store with the real setup, so a staff browser that was already signed in can act on the test servers. Real data is not at risk (the test API connects only to the test database), but it can corrupt a test run and confuse someone viewing the UI. A fix would be a separate Redis database or key prefix for test runs. That is a test-environment change, so it needs your approval | Medium (testing) |
| KPI figures remain "Not connected yet": real figures need a backend summary endpoint (a backend change, out of scope here) | Known; by design |
| Kitchen staff landing ("Hello, …" empty state) unchanged | Low |

## 6. Data safety

Browser tests used only the isolated database `caffino_grand_e2e`. It was verified by `pg_stat_activity`, used through the unchanged `E2E_DB` fixture guard, and dropped afterwards.

**Real database**
It is identical before and after this task.

The task-start baseline already differed from the end of Step 10, because of your own actions in the viewing session between 10:15 and 10:31:
- table-booking settings and hours changed;
- restaurant tables added;
- Party Hall setup edited;
- one customer table booking created;
- payment reconciliation run;
- **online ordering resumed (10:29)**.

| Record | State |
|---|---|
| Order #28 | Unchanged |
| Payments, refunds, webhooks | Unchanged |
| Customers | 99, unchanged |
| Owner | Unchanged |
| **Online ordering** | **ON** in the real database. You turned it on at 10:29; I did not change it |

**Razorpay:** 0 requests to `api.razorpay.com`; no real payment or refund.

**Services:** the test API and web server are stopped, and nothing listens on ports 3000, 8080 or 4010.
