# Table booking (Phase 7)

Customers book free tables online: they pick a date, then the number of guests, then a time slot. Staff manage bookings on the admin **Table bookings** screen, where they approve, decline, seat, complete, mark no-shows, cancel, and record walk-in and phone bookings.

This phase covers table booking only. Party Hall enquiries are not built: groups above the maximum are only handed over to `/party-hall`, which is unchanged.

## 1. What already existed (audit)

- **Schema (V6):**
  - `table_bookings`;
  - `table_booking_tables`, the allocation rows, with exclusion constraint `ex_tbt_no_overlap`. It blocks overlapping CONFIRMED or SEATED windows on the same table;
  - `table_booking_history`;
  - unique index `ux_tb_no_duplicate_active`, which allows one active booking per phone and start time.
- **Settings (V3), all NULL:**
  - booking: `table_booking_duration_minutes`, `table_turnover_buffer_minutes`, `booking_advance_days`, `max_guests_per_booking`, `approval_required_above_guests`;
  - no-shows and cancellation: `booking_grace_period_minutes`, `table_cancellation_cutoff_minutes`, `table_cancellation_policy`;
  - `table_booking_enabled` is seeded `true`.
- **Business hours:** `business_hours` with service `TABLE_BOOKING`. No rows.
- **Tables:** `restaurant_tables` has code, seating area, min and max capacity, `combinable` and `active`. No rows.
- **Permissions (V9):**
  - `table_bookings.view` and `table_bookings.manage`: owner and manager;
  - `tables.manage`: owner and manager;
  - `settings.manage`: owner only;
  - kitchen staff have none of them.
- **Entities, repositories and frontend:** entities and repositories exist for all of the above. The frontend has the `DatePicker`, `GuestSelector`, `TimeSlotPicker` and `BookingStatus` components.

**No migration was needed.** The schema already holds everything. Earlier migrations are untouched.

## 2. Decisions

- **Nothing is invented.**
  - Every limit comes from settings, hours and tables that the owner enters.
  - Online booking opens only when all of these exist:
    - the switch is on;
    - slot length;
    - turnover time (0 is allowed);
    - days ahead;
    - max guests;
    - at least one booking-hours window;
    - at least one active table.
  - Until then `GET /public/table-booking` returns only `open: false`, and the page shows "opens soon" with the contact link.
- **Optional rules switch their feature off when unset.** Nothing falls back to a default:
  - **Approval threshold.** Unset: no booking needs approval.
  - **No-show grace period.** Unset: a no-show can be marked from the start time.
  - **Cancellation cutoff.** Unset: no online cancellation, and customers are asked to call.
- **Slots.** Slots start at each window's opening time and repeat every slot length while the whole slot fits inside the window. A booking holds its tables for slot length plus turnover time.
- **Large groups get joined tables.** This follows the owner's instruction:
  - Allocation picks the smallest single table that fits.
  - Otherwise it joins *combinable* tables in the same seating area, with the fewest spare seats first, then the fewest tables.
  - The customer sees the offer, for example "Your group will be seated at 2 tables joined together (8 seats) in Indoor", and other areas that are free at that time.
- **Party Hall handoff.** Only groups above `max_guests_per_booking` see a notice and a **Party Hall** link: `/party-hall?date=…&guests=…`. There is no automatic redirect, and the Party Hall page and its Contact link are unchanged.
- **Approval.**
  - Online groups above the threshold become `PENDING_APPROVAL` and hold no table.
  - Tables are allocated when staff approve. Approval is refused (409 `NO_TABLE_AVAILABLE`) if none are free by then.
- **Verified phone.** Online bookings use the customer's OTP-verified login number, so booking requires login.
  - A visitor's choices are kept in `sessionStorage` (`cg-booking-draft`) across the login and restored afterwards.
  - Nothing personal is stored beyond the name they typed, and the draft is removed once read.
- **Staff bookings:**
  - A **walk-in** is seated now.
  - A **phone booking** takes a listed slot.
  - Both are confirmed directly and are limited by free tables, not by the online maximum.
- **No messaging is claimed.** No SMS or WhatsApp provider is configured yet (DESIGN-AUDIT gap 6), so the pages don't say "confirmation sent by SMS".

## 3. Concurrency and integrity

Every write that allocates tables runs in one transaction:

1. Lock **all active tables** (`SELECT … FOR UPDATE ORDER BY id`). This gives a single lock order, so there are no deadlocks, and concurrent bookings queue up.
2. Read the blocking allocations that overlap the window. This is a scalar query, so it is never stale.
3. Choose tables, insert the booking and its allocations, and flush.
4. The database still guards the result:
   - `ex_tbt_no_overlap` makes double-booking impossible even from a bug or a direct write; a violation is answered with 409 `SLOT_FULL`;
   - `ux_tb_no_duplicate_active` stops a double submit. Repeating the same request returns the same booking (200).

**Approval order matters.** Approval first sets the booking to CONFIRMED and flushes, then inserts the allocations. This is because the allocation rows carry the booking status through a composite foreign key.

**Releasing tables.** Status changes cascade to the allocation rows (`ON UPDATE CASCADE`), so COMPLETED, CANCELLED, DECLINED and NO_SHOW free the tables immediately.

A test sends six customers at the last table at the same moment: exactly one booking succeeds, the other five get `SLOT_FULL`, and one allocation row exists.

## 4. API

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/v1/public/table-booking` | public | `open`, dates, max guests, approval threshold, seating areas, slot length, cancellation policy |
| `GET /api/v1/public/table-booking/availability?date&guests[&seating]` | public, 120 per minute per IP | Slots with AVAILABLE, NEEDS_APPROVAL or FULL and the seating options; `partyHallSuggested` above the maximum |
| `POST /api/v1/customers/me/table-bookings` | customer, 10 per 10 min | Book. Returns 201, or 200 for a repeat. Errors: `PARTY_TOO_LARGE` 422, `SLOT_FULL` 409, `DUPLICATE_BOOKING` 409, `BOOKING_UNAVAILABLE` 409, field errors 400 |
| `GET /api/v1/customers/me/table-bookings/{n}` | customer | Own booking only (404 otherwise) |
| `POST /api/v1/customers/me/table-bookings/{n}/cancel` | customer | Only with a cutoff set and before it. Errors: `CANCELLATION_UNAVAILABLE`, `CANCELLATION_CUTOFF_PASSED` |
| `GET /api/v1/admin/table-bookings?range=today\|tomorrow\|week\|approval` | `table_bookings.view` | Rows with tables and allowed actions, counts, slot capacity, what is missing |
| `GET /api/v1/admin/table-bookings/{n}` | `table_bookings.view` | One booking |
| `GET /api/v1/admin/table-bookings/slots?date&guests[&seating]` | `table_bookings.manage` | Slots for the phone-booking drawer |
| `POST /api/v1/admin/table-bookings` | `table_bookings.manage` | Walk-in (`WALK_IN`) or phone (`PHONE` + `startsAt`) booking |
| `POST …/{n}/approve`, `decline`, `seat`, `complete`, `no-show`, `cancel` | `table_bookings.manage` | Workflow (decline and cancel need a reason) |
| `GET /api/v1/admin/table-booking/setup` | `table_bookings.view` | Rules, hours, tables, what is missing, and what this staff member may edit |
| `PUT /api/v1/admin/table-booking/settings`, `PUT …/hours` | `settings.manage` (owner) | Booking rules; replace booking hours (no overlaps) |
| `POST /api/v1/admin/table-booking/tables`, `PUT …/tables/{id}` | `tables.manage` | Add or edit tables. A table with upcoming bookings cannot be switched off (`TABLE_HAS_BOOKINGS`) |

All endpoints are in Swagger: **Table booking** and **Admin – Table bookings**. Every change is written to the audit log:

- `table_booking.created`, `.approved`, `.declined`, `.seated`, `.completed`, `.no_show`, `.cancelled`;
- `table_booking.settings_updated`, `table_booking.hours_updated`;
- `restaurant_table.saved`.

## 5. Workflow

```
online, group ≤ approval threshold (or no threshold) ──► CONFIRMED ──seat──► SEATED ──complete──► COMPLETED
online, group > approval threshold ──► PENDING_APPROVAL ──approve──► CONFIRMED
                                        └─decline (reason)─► DECLINED
CONFIRMED ──no-show (after start + grace)──► NO_SHOW
PENDING_APPROVAL / CONFIRMED ──cancel (staff with reason; customer before the cutoff)──► CANCELLED
walk-in ──► SEATED (now)        phone ──► CONFIRMED (listed slot)
```

Seating is allowed from the booking's day.

## 6. Screens

- **`/book-a-table`** (Book a Table – Desktop / Mobile):
  1. Date & guests.
  2. Time: slot pills with Available, Needs approval and Booked / Full; the offered seating is shown under the selected time.
  3. Seating preference: shown only when tables have seating areas.
  4. Your details: name, verified mobile, occasion, special request.
  - Summary card with **Confirm Booking**, or **Request Booking** when approval is needed. Mobile has a bottom bar.
- **`/bookings/[n]`** (Booking Confirmed):
  - status badge and heading, booking number, details;
  - **Add to calendar** (an `.ics` file built in the browser), **Get directions** (only when an address or coordinates are set), **Back to Home**;
  - online cancellation only when allowed, otherwise "call the restaurant".
- **`/account/bookings`:** each booking links to its page.
- **`/admin/bookings`** (Admin – Table Bookings / Admin Bookings – Mobile):
  - Today, Tomorrow, This week and Needs approval tabs;
  - a table with permission-aware actions (cards on mobile);
  - the Slot capacity panel;
  - the **Walk-in / phone booking** drawer (Drawer – New booking);
  - **Edit slots**, which opens the booking setup drawer: rules and hours for the owner, tables for owner and manager, everything read-only otherwise;
  - refreshes every 30 s and when the tab becomes visible.

## 7. Business decisions still needed (online booking stays closed until the first four are set)

- **Tables:** codes, seats (minimum and maximum), seating areas, and which tables can be joined.
- **Booking hours:** per day, lunch and dinner windows.
- **Slot length and turnover time.**
- **Booking limits:** days ahead, and the maximum guests per online booking (larger groups go to the Party Hall).
- **Optional rules:**
  - the approval threshold;
  - the no-show grace period;
  - the online cancellation cutoff and policy text.
- **Restaurant details:** address or map coordinates (for Get directions) and the phone or WhatsApp number (for "call to change").
- **SMS / WhatsApp provider:** for booking confirmations (see DESIGN-AUDIT gap 6).

## 8. Fix to earlier phases found in this phase

`business_hours` and `menu_item_availability` store times in `time` columns. With `hibernate.jdbc.time_zone: UTC` and the JVM in India time, Hibernate shifted them by +5:30 when reading and writing: a window stored as 10:00 was read as 15:30. Phase 6 ordering hours and dish availability windows were affected too, but untested because no hours existed.

The `LocalTime` fields now use `@JdbcTypeCode(SqlTypes.LOCAL_TIME)`, which binds them directly with no conversion. A regression test checks that the stored text equals the entered time.

## 9. Test results (final run, 12 Nov 2026)

| Suite | Result |
|---|---|
| Backend (Maven, Testcontainers PostgreSQL + Redis) | **158 / 158** (129 earlier + 29 in `TableBookingApiTest`) |
| TypeScript, ESLint | Pass, 0 problems |
| Vitest | **93 / 93** (85 earlier + 8 in `table-booking.test.tsx`) |
| Production build | Pass. `/dev/*` returns 404 |
| Responsive e2e (360–1920, now including the open Book a Table form, `/bookings/1` and `/admin/bookings`) | **126 / 126** |
| Website e2e | **17 / 17** |
| Ordering e2e (Phase 6 regression) | **13 / 13** |
| Auth e2e | **14 / 14** |
| Booking e2e (`e2e/booking.mjs`) | **13 / 13** |

**`TableBookingApiTest` covers:**

- **Readiness:** the closed state, what is missing, the switch, and that only configured values are published.
- **Availability:** slot generation, joined tables, the Party Hall threshold, seating areas, the date window, the approval threshold, and the allocator.
- **Customer booking:** instant confirmation with the verified phone and idempotent repeats; joined tables; pending bookings hold no tables; only published slots; full slots; turnover buffer; six-way concurrency; ownership and anonymous or staff refusal; cancellation cutoff.
- **Staff:** kitchen staff refused; manager versus owner rights; approval allocates tables; approval refused when tables were taken; decline needs a reason; seat, complete and no-show timing; walk-in and phone bookings; slot capacity.
- **Setup:** the owner opens booking; times are stored exactly; invalid hours, settings and tables are refused; a table with bookings cannot be switched off.

The booking e2e uses temporary `E2E-` tables, hours and rules. It refuses to run if real ones exist, and it restores the previous settings and deletes everything it created.

Screenshots are in `docs/design/screenshots/phase-7/`: `flows/` (booking e2e), `responsive/` and `design-reference/`.

## 10. Later change (Phase 8)

The Party Hall page that large groups are linked to now hosts the enquiry form once the owner configures the hall (see [PARTY-HALL.md](PARTY-HALL.md)). It still reads `?date=&guests=` from Book a Table.
