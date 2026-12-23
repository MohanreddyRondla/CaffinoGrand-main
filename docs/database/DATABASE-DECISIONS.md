# Database decisions

## D1. Double booking is prevented by PostgreSQL itself

**Table bookings**

| Status | Blocks the table? |
|---|---|
| PENDING_APPROVAL | No (a request waiting for staff) |
| CONFIRMED | **Yes** |
| SEATED | **Yes** |
| COMPLETED | No: the table is released when guests leave, even before the booked end time |
| CANCELLED, DECLINED, NO_SHOW | No |

- One booking can use several tables through `table_booking_tables` (one row per table).
- The rule is enforced by
  ```sql
  EXCLUDE USING gist (table_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
      WHERE (booking_status IN ('CONFIRMED','SEATED'))
  ```
- **Why allocation rows carry copies of status and time.** An exclusion constraint can only look at one table. The allocation therefore holds `booking_status`, `starts_at` and `ends_at`, and a composite foreign key with `ON UPDATE CASCADE` copies every change from the booking.
  - Approving, moving or cancelling a booking re-checks overlaps automatically.
  - The copies can never drift: a direct edit of an allocation fails the FK.
- Windows are half-open (`[start, end)`), so back-to-back bookings are allowed.
- The blocked window is set by the application: start + `table_booking_duration_minutes` + `table_turnover_buffer_minutes`.
- `ux_tb_no_duplicate_active` stops the same phone number from holding two active bookings with the same start (double submit).

**Party hall**

| Status | Blocks the hall? |
|---|---|
| REQUESTED, QUOTED | No: many enquiries may wait for the same date |
| APPROVED | **Yes** (held while the advance is awaited) |
| CONFIRMED | **Yes** (advance received) |
| COMPLETED | **Yes** |
| REJECTED, CANCELLED, EXPIRED | No |

- Enforced by `ex_phb_no_overlap` on `party_hall_bookings`.
- A blocking booking must have an exact `starts_at` and `ends_at` (`ck_phb_blocking_needs_window`), because a NULL bound would mean an infinite range.

**Locking and transactions** (verified by tests)
- The constraint alone guarantees correctness: with 8 simultaneous attempts, exactly 1 succeeds.
- In that raw race, PostgreSQL may reject the losers either with `23P01 exclusion_violation` or with `40P01 deadlock_detected`. Both are safe, but the second makes for a poor error message.
- **Service rule for Phase 7:** inside one `@Transactional` method:
  1. Lock the resource rows first: `RestaurantTableRepository.findAllByIdForUpdate` (ordered by id) or `PartyHallRepository.findByIdForUpdate`.
  2. Check availability.
  3. Write the booking.

  This serialises competing attempts. Tests show the losers then always get a clean `23P01`, with no deadlocks. Map `23P01` to "This slot was just taken" and retry once on `40P01`.
- The history row is written in the same transaction as the status change, so a rejected approval leaves no history (tested).

## D2. Order status and payment status are separate

- `orders.status` is the kitchen and pickup flow: PENDING_PAYMENT → PLACED → ACCEPTED → PREPARING → READY → COMPLETED, or REJECTED / CANCELLED.
- `orders.payment_status` is UNPAID / AUTHORIZED / PAID / PARTIALLY_REFUNDED / REFUNDED / FAILED.
- A deferred constraint trigger refuses PAID (and the refund states) unless a `payments` row for the order is CAPTURED (or partially or fully refunded). A browser "payment success" alone can never mark an order paid.
- The check runs at commit, so the service can update the payment and the order in either order inside one transaction.

## D3. Payments are attempts; transactions are the evidence

- **`payments`** has one row per attempt (Razorpay order) or counter collection.
  - Failed attempts may be retried.
  - `ux_payments_one_success_per_order` allows only one AUTHORIZED, CAPTURED or PARTIALLY_REFUNDED payment per order, which is the duplicate payment protection.
- **`payment_transactions`** is an append-only trail of provider events, used for reconciliation.
  - (razorpay_payment_id, type) is unique.
  - A `CHECKOUT_CALLBACK` row requires `signature_verified = true`.
- **Cash or UPI at the counter** is recorded as a payment with method CASH or UPI_AT_COUNTER, `collected_by_user_id` and `collected_at` (enforced).
- **Refunds:**
  - A trigger locks the payment row and rejects any refund that makes PENDING + PROCESSED exceed the amount.
  - The idempotency key is unique, as is `razorpay_refund_id`.
- **Webhooks:**
  - Every delivery is stored first.
  - (provider, event_id) is unique, and `insertIfAbsent` (`ON CONFLICT DO NOTHING`) returns 0 for redeliveries, so a duplicate is a no-op that doesn't abort the transaction.
  - Events with an invalid signature are stored for investigation but can never be PROCESSED.

## D4. Price snapshots

- `order_items` copies the item name, diet type and unit price (portion plus add-ons) at checkout.
- `order_item_customizations` copies each option's name and price.
- `orders` copies the GST rate applied.
- Later menu or settings changes never alter past orders (tested).
- The database checks `line_total = unit_price × quantity` and `total = subtotal + tax + packaging − discount`.
- Menu items are archived rather than deleted. If one is ever hard-deleted, the order line keeps its snapshot and the link becomes NULL.

## D5. Money

- `numeric(12,2)` and `BigDecimal` everywhere; there are no floating-point columns.
- Each money table stores `currency` (default `INR`, checked `^[A-Z]{3}$`).
- `Money.toPaise` converts to Razorpay's integer paise without rounding (`RoundingMode.UNNECESSARY`): an amount with more than 2 decimals fails loudly.

## D6. Enums as varchar + CHECK

- PostgreSQL enum types make adding and removing values awkward in migrations.
- `varchar` plus CHECK is just as strict, readable in SQL, and maps directly to `@Enumerated(STRING)`.

## D7. Configuration lives in one settings row

- `restaurant_settings` is a singleton (unique index on a constant column).
- Every value the owner has not supplied is NULL. The seed only contains confirmed facts and launch toggles (pickup on, drive-in on, delivery off, COD off).
- `accepting_orders` starts **false**: ordering cannot go live until the owner has entered tax, timings and so on and switched it on.
- Opening hours are rows in `business_hours`, not settings, because there can be several windows per day per service.

## D8. Security-related storage

| Item | Rule |
|---|---|
| Passwords | BCrypt through Spring's delegating encoder. The CHECK requires a `{id}` prefix, so plaintext cannot be stored by mistake. |
| OTPs | Only an HMAC-SHA256 hex digest (keyed with a server secret) is stored, and the CHECK enforces the hex format. Expiry is required. Attempts are capped at `max_attempts`. One live code per phone and purpose. Indexed for per-phone rate limiting. |
| Audit log | Append-only: a trigger rejects UPDATE and DELETE. The only exception is the FK nulling `actor_user_id` when a user is deleted. |
| Customer data | Phone, email and addresses live in identity tables. Orders keep name and phone snapshots so a profile can be anonymised (`users.deleted_at`) without breaking the order history. Raw provider payloads are stored without card data. |
| Roles | OWNER: all staff permissions. MANAGER: operations, but no staff management, settings changes or audit access. KITCHEN_STAFF: `orders.view/accept/prepare/hand_over` only. CUSTOMER: own profile, orders, bookings and reviews. |

## D9. Things deliberately not built

- **DeliveryDetails:** not in the Phase 2 entity list, and delivery is disabled. `customer_addresses` and `fulfilment_type = DELIVERY` are ready for it.
- **Holiday or closure dates and per-slot table capacity rules:** to add when the owner defines them.
- **Row-level security:** authorisation is done in the API (Phase 3).

## D10. Outstanding business decisions

These are stored as NULL or defaults today and need the owner's answer:

1. GST rate, and whether menu prices include GST.
2. Packaging charge model and amount.
3. Opening hours per service (restaurant, ordering, table booking, party hall).
4. Table list (codes, capacities, seating areas, which can be joined).
5. Table booking duration, turnover buffer, grace period (when a late guest becomes a no-show), booking window (days ahead), max guests, and approval threshold.
6. Cancellation rules: cutoff for tables, and the hall cancellation and refund policy.
7. Party hall capacity, pricing model (base, per person or package), packages, time slots, and minimum notice.
8. Advance policy for the hall: percentage or fixed amount, and its value.
9. Restaurant details: address, phone, WhatsApp, email, GSTIN, legal name, map coordinates.
10. Pickup timing: default prep time, slot interval, scheduling horizon, minimum order amount.
11. Role boundaries (proposed in V9, please confirm):
    - Can a Manager change settings or manage staff? Currently no.
    - Can Kitchen staff reject orders or toggle item availability? Currently no.
12. Whether COMPLETED should release a table before the booked end time (currently yes).
