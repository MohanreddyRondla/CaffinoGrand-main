# Table booking: admin tables → customer website — investigation and fixes

Date: 2026-11-19.

## 1. Root cause

**The tables were saved and the integration was working. Online booking was closed because four required
booking rules had never been set, and nothing on the screen where tables are added made that clear.**

What the database the site was running on (`caffino_grand_demo`) contained:

| What | Value |
|---|---|
| Tables | 2 active: `TABLE 1` and `T2` (created 17 Nov), 1–10 guests each |
| Booking hours | 2 windows |
| Online booking switch | on |
| Slot length, turnover time, days ahead, maximum guests | **all four not set** |
| Bookings | 0 |

Online booking opens only when every required value exists: slot length, turnover time, how many days ahead,
maximum guests per booking, booking hours, and at least one active table. Until then the public API publishes
`open: false` and nothing else, and the Book a Table page shows "Online table booking opens soon". That gate is
deliberate (a slot cannot be offered without knowing how long it lasts), but from the admin side it looked like
"my tables are not showing".

The business database (`caffino_grand`) has all four rules set (120 min, 10 min, 5 days, 10 guests), two tables
and two bookings: there the same code works, which is what ruled out a code fault.

Each possible cause in the brief, checked:

| Possible cause | Finding |
|---|---|
| Tables not persisted | They are (`restaurant_tables`), confirmed by query |
| Admin and customer use different APIs or data | Different endpoints, one table: admin `…/admin/table-booking/tables`, customer `…/public/table-booking` and `/availability`, both read `restaurant_tables` |
| Hardcoded or static tables on the customer page | None. The page calls the API in the browser on every visit; there is no fallback list |
| Caching | None. `instant = false`, client-side fetch, and the server reads the tables on every request |
| Wrong restaurant / tenant scope | Single-restaurant system; no scope to get wrong |
| Wrong filtering | Inactive tables are excluded and capacity is respected (tested) |
| Response shape mismatch | None |
| **Configuration gate** | **This one** |

## 2. What was changed

Because the fault was "nobody could tell why", most of the fix is making the state visible; the rest closes gaps
the brief asked for.

**Admin**
- Booking setup drawer: the status at the top now reads "Customers cannot book a table yet. The Book a Table page
  stays closed, and your tables are not offered, until everything below is set", followed by the exact list.
- Tables section: a summary line, e.g. "1 of 1 table is active; the largest seats 2. They will be offered to
  customers once online booking is open", or "Customers are offered these tables now".
- Saving a table while booking is closed says so in the confirmation ("Table T1 added. Online booking is still
  closed: 4 more things to set").
- Each table shows Active / Off, with **Delete** next to Edit. Delete asks for confirmation.
- A permanent **"Tables and setup"** button on the Table bookings toolbar. Before, once booking was open the only
  way back to the tables was a small "Edit slots" link (found by the end-to-end test).

**Backend**
- `DELETE /api/v1/admin/table-booking/tables/{id}` (`tables.manage`). Only a table that no booking has ever used
  can be deleted; otherwise `409 TABLE_HAS_HISTORY` and the message says to switch it off instead. Audited.
- `GET /api/v1/public/table-booking` adds `seating: { tables, largestTable, largestGroup }`: a summary of the
  active tables. No table codes or ids are published.
- `GET /api/v1/public/table-booking/availability` adds `seatable`: false when no active table (or set of joinable
  tables) could seat the group at any time.

**Customer page**
- Under the guest selector: what the restaurant's tables can seat, from that summary, e.g. "3 tables can be booked
  online; the largest seats 6. For more than 6 guests, send a Party Hall enquiry."
- A group no table can seat gets "We don't have a table for 7 guests… Online we can seat up to 6 together"
  instead of "All tables are taken on this date. Try another date", which was untrue for that case.

Already in place and unchanged: add / edit tables, capacity (minimum and maximum), seating area, active switch,
joinable tables, display order; server-side allocation of the smallest fitting table; table locks plus a database
exclusion constraint against double booking; switching a table off is refused while it has upcoming bookings;
loading skeleton, closed state, no-times state and retry on the customer page.

Not added: a separate "table type" (Regular, Couple, Family, Outdoor). The existing **seating area** field covers
it (customers see it as a seating preference); a second field would duplicate it.

No database migration was needed.

## 3. Tests

| Suite | Result |
|---|---|
| Backend table booking tests | 33 pass (4 new) |
| Backend, full suite | 305 tests, 0 failures, 0 errors |
| Frontend unit suite | 398 tests in 41 files pass (10 new) |
| TypeScript, ESLint | clean |
| End-to-end, two real browsers (`e2e/table-integration.mjs`) | 16 steps, 0 problems |

New backend tests: the brief's example (T1 2 seats, T2 4, T3 6, T4 4 but inactive) gives each group the smallest
table that fits, never T4, and says a group of 7 cannot be seated; tables created through the admin API open
booking at once; a switched-off table is not used even when it is the only one free, and becomes bookable the
moment it is switched on; a capacity change, switching off and deleting each change the next customer request;
saving the same code twice never creates a second record; a used table cannot be deleted and its booking keeps
its table; only staff with `tables.manage` can delete.

New frontend tests: the closed explanation and missing list; the table summary; the "saved, but still closed"
message; delete with confirmation, and the refusal message; read-only for staff without table rights; the
customer hint; the "no table for N guests" message versus the "all taken on this date" message.

## 4. End-to-end run (your 16 steps)

Run against an isolated test database (`caffino_grand_e2e`, created empty for this) so that nothing was added to
the demo or business data. It was left empty again afterwards: 0 tables, 0 bookings.

| Steps | Result |
|---|---|
| 1 | Signed in to the admin as an Owner |
| 2 | Created T1 (2 seats). **Reproduced the reported symptom:** saved in the database, customer page still closed; the admin now explains why |
| — | Set the four rules and booking hours |
| 3–5 | Created T2 (4) and T3 (6); database `T1:2, T2:4, T3:6`; admin shows "Open to customers" |
| 6–9 | Fresh customer session: "3 tables can be booked online; the largest seats 6"; 2 guests offered a 2-seat table; no table code or id sent to the browser |
| 10–11 | 4 guests → the 4-seat table; 6 guests → the 6-seat table; 7 guests → told no table can seat them |
| 12–14 | T2 switched off in the admin; on refresh the customer sees "2 tables…" and 4 guests are now offered the 6-seat table |
| 15 | Customer booked for 6: CONFIRMED, and the server assigned T3 |
| 16 | Booking listed in the admin; that time is FULL for 6 guests, other times that day still free, 2 guests can still book it (T1); pressing Confirm again returns the same booking, not a second one (1 booking, 1 table held) |

Screenshots: `docs/design/screenshots/table-integration/` (`01`–`10`).

Not covered by the browser run: deleting a table (API and component tests only), two different customers racing
for the last table (existing concurrency API test), and phone-width layout of the changed screens.

## 5. What you need to do on the demo database

Your demo tables are saved, but customers still cannot book there, because the four rules are empty. I did not
fill them in: slot length, turnover time, booking window and maximum party size are your decisions. In
Admin → Table bookings → **Tables and setup** → Booking rules, set and save:

| Rule | Your business database uses |
|---|---|
| Slot length | 120 min |
| Turnover time | 10 min |
| Bookings open | 5 days ahead |
| Max guests per booking | 10 |

The Book a Table page opens on the next page load, with your `TABLE 1` and `T2`.

## 6. Files

Backend: `bookings/web/BookingDtos.java`, `AdminTableBookingController.java`;
`bookings/service/TableBookingService.java`, `BookingSetupService.java`;
`bookings/repository/TableBookingTableRepository.java`; `audit/service/AuditActions.java`;
test `web/TableBookingApiTest.java`.

Frontend: `lib/bookings.ts`; `app/admin/bookings/SetupDrawer.tsx`, `BookingsBoard.tsx`;
`app/book-a-table/BookTableView.tsx`; test `components/booking/table-setup.test.tsx`;
`e2e/table-integration.mjs`.
