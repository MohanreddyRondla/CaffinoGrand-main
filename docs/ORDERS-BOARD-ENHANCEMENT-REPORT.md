# Orders Board: UI/UX and Animation Enhancement

Date: 2026-11-14. Status: **implemented; verification partly incomplete** (section 5). Awaiting your review.

Frontend only. No backend, API, database schema, order business logic, payment, permission or filter changed. No invented figures or customer details.

## 1. UI improvements

**Ordering status (header area)**
- A status panel at the top of the board says plainly **"Online ordering is active"** (green) with **"New orders are currently being accepted."**
- When paused, it says **"Online ordering is paused"** (amber) and that orders already placed still need to be completed.
- Its dot pulses once when the state changes.
- The Pause / Resume button sits in the panel (desktop; phones keep the bottom switch). It shows a spinner while working and can't be pressed while another action runs.
- **Both directions now ask first:**
  - "Pause new online orders?" (title kept: an existing test pins it);
  - "Resume online orders?", which is new.
- Kitchen staff see the status but no control, as before.
- The header title, "Pickup only" and the "Accepting orders" badge are unchanged.

**Filters**
- All, Self pickup, Drive-in and Scheduled now **each show an accurate count** of today's board orders.
- Before, only "All" had a count, and it shrank to the filtered number when another filter was selected.
- Selected: forest green with white text. Unselected: white with a border. Hover eases (shared Chip).
- **Phones:** the filters were hidden below 768px. They now appear as a scrollable row above the column tabs; the page itself never scrolls sideways.
- Filtering logic unchanged.

**Columns**
- Each heading has its status colour dot: New amber, Preparing blue, Ready green, Picked up grey.
- The count badge is in the same colour and pulses once when the number changes.
- Headings are slightly smaller, so "Ready for pickup" stays on one line at 1440px.
- Empty states have an icon and the requested text:

  | Column | Empty state |
  |---|---|
  | New | "You're all caught up! No new orders right now." |
  | Preparing | "Nothing in preparation at the moment." |
  | Ready | "No orders waiting for pickup." |
  | Picked up | "Completed orders will appear here." |

- The four-stage workflow is unchanged. Picked up still has no phone tab (approved design).

**Order cards**
- The order number stays prominent, next to its status badge.
- **New: the next step in plain words:**

  | Status | Next step shown |
  |---|---|
  | New | "Review and accept this order" |
  | Accepted | "Start preparing when the kitchen begins" |
  | Preparing | "Mark as ready when preparation is complete" |
  | Ready, paid | "Complete handover when the customer collects the order" |
  | Ready, unpaid (manager view) | "Collect payment, then hand over" |
  | Picked up | "Order successfully handed over" |

  The kitchen-staff view of an unpaid Ready order keeps "Awaiting payment at the counter".
- **Waiting time first and easy to scan:** clock icon and bold age, e.g. "🕒 8 min ago · Placed 12:22 PM".
  - It updates every 30 s without animating.
  - **No warning colours:** no waiting-time thresholds exist in the business rules, so none were invented.
- Items keep 18px text with bold quantities. A divider separates them from the order type, payment and total (the total is now 18px).
- Cards get a deeper shadow on hover.

**Actions**
- Labels unchanged (Accept, Reject, Start preparing, Mark ready, Collect, Handed over), with existing hover and pressed states.
- **Duplicate-submission protection:**
  - While an action runs, every other button on that card is disabled too.
  - A second tap sends nothing.
  - The board accepts one action at a time.
- The button spinner during the request is unchanged.
- **Success is shown only after the server confirms:** the toast plus a short green ring on the card. Errors show an error toast that stays until dismissed.
- Reject (reason), Collect (method) and Handed over (code) keep their confirmations. Authorization and backend validation are unchanged.

## 2. Animations introduced (all off with reduced motion)

| Animation | Detail |
|---|---|
| Page entrance | The four columns fade and rise in, 30ms apart (200ms each) |
| New and moving cards | A card that appears after the board has loaded (a new order, an order moving to another column, a filter change) rises in once. Cards already on screen never re-animate on the 15 s refresh |
| New order received | A gold ring and "New order received" for 4 s on orders that arrive while the board is open. No flashing |
| Confirmed action | A short green ring (1.5 s) after the server confirms |
| Counts and status dot | One gentle pulse when they change |
| Hover and press | Card shadow and button transitions (Step 9) |
| Notifications | Slide-in toasts: success and info close themselves, errors stay (Step 9) |

No library was added; everything is CSS (`globals.css` keyframes from Steps 9 and 10). Nothing blocks interaction, and nothing loops.

## 3. Files changed (all in `apps/web`)

| File | Change |
|---|---|
| `src/app/admin/orders/OrdersBoard.tsx` | Status panel, pause and resume confirmations, filter counts and mobile filter row, column dots / animated counts / empty states, card redesign (next step, waiting time, highlights, entrance), per-card duplicate protection; new `OrderingStatus` and `ColumnCount` |
| `src/app/admin/orders/orders-board-enhancement.test.tsx` (new) | 7 unit tests: status texts, Resume confirmation and success-after-server, kitchen staff without control, filter counts, next-step texts, new-order highlight, duplicate-tap protection |
| `src/app/admin/orders/kitchen-board.test.tsx` | **Three expected texts updated to the new empty-state copy you specified** (equally strict); no other change |
| `src/components/admin/admin-refinements.test.tsx` | **Test name only:** "Pause asks first; Resume does not" became "Pause asks first", because Resume now asks too. Its assertions are unchanged |

Not changed: `apps/api`, migrations, `designs/`, `e2e/fixtures.mjs`, and all browser suites.

## 4. Before and after screenshots

Folder: `docs/design/screenshots/orders-board-enhancement/`.

**`before/` and `after/`** come from the kitchen suite, on the same seeded test orders:
- `01-loading-desktop`;
- `02-empty-desktop`;
- `03-manager-board-desktop`;
- `04-kitchen-*` at 360, 390, 768, 1024 and 1440 (phone tabs included);
- `05`–`09`: each card state;
- `10-keyboard-focus-accept`;
- `11-order-drawer-kitchen-note`;
- `12-handover-dialog-*`.

`regression/` holds the ordering, payments and responsive screenshots.

## 5. Tests executed

| Check | Result |
|---|---|
| TypeScript, ESLint (`src`, `e2e`), production build | Pass |
| Orders board unit tests | **14/14** (7 existing + 7 new) |
| Full Vitest | Run 1: 230/231. Run 2: **231/231**. Run 3: 229/231. The failures are always in `checkout-refinements.test.tsx`, a file this change does not touch: 5-second timeouts under load (only about 2.3 GB of 16 GB memory was free). That file passes **7/7** twice on its own. The same intermittent timeout class is recorded in the Step 2–4 reports. Not fixed (a timeout change needs your approval) |
| **Kitchen (orders board) browser suite** | **15/15** |
| **Ordering** | **13/13** |
| **Payments** | **13/13** |
| Responsive | **150/150** checks passed, including `/admin/orders` at every width. The suite then failed in its final cleanup because **I dropped the test database while it was still running**. My error; it did not affect any check or the real database |
| Admin shell | **23 of 28**, then stopped at "staff signed in", because the backend had been stopped at your request mid-run. The remaining 5 checks did not run |
| Accessibility sweep (axe) | **Not run:** it needs the backend, which was stopped at your request |

**What the kitchen suite verified on the new board:**
- No horizontal overflow at 360, 390, 768, 1024 and 1440.
- Items at least 18px; actions and phone tabs at least 44px.
- New, Preparing and Ready side by side from 768px.
- Kitchen staff see no manager actions.
- Card content: "Placed … · n min ago", state edge, arrival, and "Awaiting payment at the counter".
- **Keyboard:** Tab reaches Accept with a visible 2px focus ring, and Enter accepts the order.
- **Reduced motion:** no animation on the board.
- The handover dialog fits and focuses the code field.

**Other behaviour covered:**
- **Order actions (ordering suite):** live updates and the four statuses: Accept, Start preparing, Mark ready, customer arrival over the live connection, and handover to Picked up.
- **Console errors:** no new ones were reported by the suites.

## 6. Remaining issues and decisions

| Item | Note |
|---|---|
| Re-run the admin-shell suite and the accessibility sweep | They need the backend; run them when you want, with no browser tabs open on localhost:3000 |
| Continuous "live" pulse on the status dot | Not added. The project's motion rule (250ms maximum, nothing looping, enforced by a unit test) conflicts with it. The dot pulses once per change instead. Say if you want a continuous pulse, and I'll change the rule and its test with your approval |
| Waiting-time warning colours | Need thresholds from you (the audit proposed 10 and 20 minutes). Neutral until then |
| Tablet layout | Kept at three columns from 768px; the approved kitchen requirement and its test need all active columns visible |
| Animating a card's path between columns | Cards rise into their new column instead of sliding across. A cross-column slide needs a layout-animation library or the experimental View Transitions API, which the rules asked to avoid |
| Pause dialog title | Kept as "Pause new online orders?". The suggested "Pause incoming orders?" would break an existing test that pins the title; say if you prefer it |
| Intermittent checkout unit-test timeout | Pre-existing, load-related; a longer timeout for that test needs your approval |

## 7. Data safety

- **Isolated testing:** browser suites ran only on `caffino_grand_e2e` (verified by `pg_stat_activity`, unchanged `E2E_DB` guard). It was then dropped.
- **Real database:** identical before and after: Order #28, payments, refunds, webhooks, the 99 customers and the Owner unchanged; audit rows 967.
- **Online ordering:** remains **ON** in the real database (you turned it on earlier today). I did not change it.
- **Razorpay:** 0 requests to `api.razorpay.com`.
- **Services:** the backend is stopped, as you asked. The website (new build) is still running on port 3000.
