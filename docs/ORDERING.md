# Food ordering (Phase 6)

Pickup ordering for Caffino Grand: cart → checkout → order → kitchen board → pickup handover. Self pickup and drive-in only; delivery stays disabled. Cash / UPI at pickup is live; online payment through Razorpay **Test Mode** was added in Phase 9 — see [PAYMENTS.md](PAYMENTS.md).

## 1. Audit summary (what already existed)

| Area | Existing (reused, not duplicated) |
|---|---|
| Schema (V5, V7) | `orders` (status + separate payment status, snapshots, `idempotency_key` unique, total check), `order_items` / `order_item_customizations` (price snapshots), `order_status_history`, `pickup_details` (drive-in requires vehicle number; arrival and handover columns), `coupons` / `coupon_redemptions`, `payments` (one success per order), `payment_transactions` (append-only), `payment_webhook_events` (dedupe), deferred trigger: an order can only be PAID with a CAPTURED payment |
| Settings (V3, V10) | `accepting_orders` (false until the owner switches it on), pickup / drive-in / delivery toggles, online / pay-at-pickup / COD toggles, prep time, slot interval, schedule horizon, minimum order, tax rate and inclusive flag, packaging model; `business_hours` with an ORDERING service. **All business values are NULL**: nothing is invented |
| Permissions (V9) | `orders.view / accept / reject / prepare / hand_over / pause / collect_payment`. KITCHEN_STAFF has only `view, accept, prepare, hand_over` |
| Domain | `Order.transitionTo` (status + history in one unit of work), `OrderItem.snapshotOf`, `Payment.forOrder`, `Money.toPaise`, repositories with row locks |
| Infrastructure | Redis rate limiter, audit log, AfterCommit hook, `ApiException` + envelope, `Idempotency-Key` allowed by CORS, `spring-boot-starter-websocket` on the classpath (no endpoint yet) |
| Frontend | Menu, item detail (pricing in paise, Add to Cart disabled by `ONLINE_ORDERING_AVAILABLE`), account order history, admin shell with `/admin/orders` in the navigation, `QuantitySelector`, `RadioGroup` cards, `Drawer`, `ConfirmDialog`, `Toast` |
| Designs | Cart, Checkout, Order Tracking (desktop + mobile), overlays "Coupon applied" and "Arrival notified"; admin Orders board (desktop + mobile), Order detail (mobile), overlay "Order handed over" |

**Not designed:** the pickup verification code (customer and staff), cash collection, reject reason and the empty cart. These are built from existing components and flagged for review.

## 2. Decisions

1. **Statuses follow the existing enum.** `PENDING_PAYMENT → PLACED → ACCEPTED → PREPARING → READY → COMPLETED`, plus `REJECTED` and `CANCELLED`.
   - "Handed over" is `COMPLETED`, with `pickup_details.handed_over_at/by`. No new status is added.
   - The requested HANDED_OVER maps onto it, so the database stays unchanged.
2. **Transitions** are enforced in `OrderWorkflow` (one table) plus permissions:

   | From | To | Who |
   |---|---|---|
   | PLACED | ACCEPTED | staff `orders.accept` |
   | ACCEPTED | PREPARING | staff `orders.prepare` |
   | PREPARING | READY | staff `orders.prepare` |
   | READY | COMPLETED | staff `orders.hand_over` + correct handover code + order PAID |
   | PLACED, ACCEPTED, PREPARING | REJECTED | staff `orders.reject` (reason required) |
   | PLACED (unpaid) | CANCELLED | the customer who owns it |
   | PENDING_PAYMENT | PLACED / CANCELLED | system (verified payment event / failure), Phase 9 |

3. **Money** is all on the server, with `BigDecimal`.
   - **Unit price** is the chosen portion price (or the base price), plus add-ons. Line = unit × quantity.
   - **Discount** comes from an eligible coupon, and is capped at the subtotal.
   - **Tax** is charged only when `tax_rate_percent` is set:
     - Exclusive: tax = (subtotal − discount) × rate, HALF_UP to 2 dp.
     - Inclusive (`prices_include_tax = true`): `tax_amount = 0`, and the included GST is shown for information.
   - **Packaging:** `FLAT_PER_ORDER` adds the value; `PER_ITEM` adds value × total quantity. NONE or unset adds nothing.
   - **Total** = subtotal + tax + packaging − discount, which is checked by the database too.
   - Client prices are never read. Checkout re-prices everything from the database.
4. **Ordering gate.** Checkout needs `accepting_orders`, an enabled pickup method, an enabled payment method, and an open ORDERING window if any windows are configured. Delivery and COD are refused.
5. **Pickup time.**
   - ASAP is always offered. Its estimate is `max(default_prep_time, longest item prep time)`, shown only when configured.
   - "Schedule for later" needs `pickup_slot_interval_minutes` **and** ORDERING business hours. Slots are aligned to the interval, start at least one prep time from now, sit inside the opening windows, and stay within `max_schedule_days_ahead` (same day when unset).
   - A slot that isn't in the server's list is rejected.
6. **Idempotency.** The client sends an `Idempotency-Key` (UUID) with "Place order". The server stores it with a SHA-256 fingerprint of the normalised request:
   - same key and same request → the existing order is returned;
   - same key and a different request → 409 `IDEMPOTENCY_KEY_REUSED`.
   - The unique index catches concurrent duplicates.
7. **Handover code.** A 6-digit code derived on the server as HMAC-SHA256(secret, `handover|orderId`).
   - Nothing reversible is stored. The owner customer sees it on the tracking page, and staff type it in.
   - The comparison is constant-time.
   - Wrong attempts are counted on the order and rate-limited (5 per 15 minutes per order) and audited.
   - It is single-use: once handed over, the order is COMPLETED and further verification is refused.
   - The secret comes from `CAFFINO_HANDOVER_SECRET`.
8. **Cash at pickup.**
   - The order is created as `PAY_AT_PICKUP` / `UNPAID`.
   - Staff with `orders.collect_payment` record the cash. The order is row-locked, and the amount must equal the total.
   - Recording creates `payments` (CASH, CAPTURED, collected_by/at) and a `payment_transactions` CASH_COLLECTION row, then sets the order to PAID.
   - The database trigger and the one-success index make duplicates impossible.
   - Handover requires PAID. Kitchen staff cannot collect cash (V9), so a manager or owner records it at the counter.
9. **Online payments (Phase 9, Test Mode).** Implemented as described in [PAYMENTS.md](PAYMENTS.md); the notes below describe the Phase 6 groundwork it builds on.
   - There is a `PaymentGateway` interface; only `UnavailablePaymentGateway` is registered.
   - `PaymentEventProcessor` applies server-verified events (authorised / captured / failed) idempotently, under a row lock, with a transaction trail. Phase 9's webhook and callback will call it.
   - Checkout refuses `ONLINE` with `PAYMENT_METHOD_UNAVAILABLE`, and the UI shows it as "coming soon".
10. **Cart.**
    - The browser keeps only item ids, option ids, quantities and notes, in `localStorage["cg-cart"]`; nothing personal is stored.
    - A logged-in customer's cart is also saved in Redis (7 days), so it follows them across devices.
    - `POST /api/v1/cart/quote` prices and validates lines against the live menu. It reports unavailable or changed items so the customer must update the cart.
11. **Coupons** are validated at quote time and again at checkout:
    - active, inside the validity window, minimum order met;
    - total and per-customer usage limits checked under a lock on the coupon row;
    - customer login required.
    - No coupons are created; the admin for them comes in Phase 8.
12. **Real-time.**
    - A plain WebSocket at `/ws/orders` uses the session cookie and checks the origin.
    - Customers receive events only for their own orders. Staff with `orders.view` receive board events.
    - Events carry no personal data (`{orderNumber, status, paymentStatus}`); clients then re-read through REST.
    - REST polling every 20 s is the fallback.

## 3. Database changes (V11, additive)

`V11__ordering.sql`:
- `orders.checkout_fingerprint varchar(64)`: the idempotency fingerprint.
- `pickup_details.handover_failed_attempts integer NOT NULL DEFAULT 0`.
- `ck_pd_handover_by`: a handover needs both time and staff when set. FK `ON DELETE SET NULL` keeps working, because only the pair is checked at write time.
- `ix_orders_ready_today` (status, ready_at), for the board.

Earlier migrations are untouched.

## 4. API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/v1/public/ordering` | public | Ordering open?, pickup methods, payment methods, ASAP estimate, pickup slots, charges configuration |
| POST | `/api/v1/cart/quote` | public (customer for coupons) | Validate and price cart lines |
| GET / PUT | `/api/v1/customers/me/cart` | customer | Saved cart |
| POST | `/api/v1/customers/me/orders` | customer, `Idempotency-Key` | Place order |
| GET | `/api/v1/customers/me/orders` | customer | History (existing) |
| GET | `/api/v1/customers/me/orders/{orderNumber}` | owner | Detail, timeline, pickup, payment, handover code |
| POST | `/api/v1/customers/me/orders/{orderNumber}/cancel` | owner | Cancel while PLACED and unpaid |
| POST | `/api/v1/customers/me/orders/{orderNumber}/arrived` | owner | Drive-in "I've arrived" |
| GET | `/api/v1/admin/orders` | `orders.view` | Board (active + today's completed) |
| GET | `/api/v1/admin/orders/{orderNumber}` | `orders.view` | Detail |
| POST | `/api/v1/admin/orders/{orderNumber}/accept` · `/start-preparing` · `/ready` | `orders.accept` / `orders.prepare` | Kitchen flow |
| POST | `/api/v1/admin/orders/{orderNumber}/reject` | `orders.reject` | Reject with reason |
| POST | `/api/v1/admin/orders/{orderNumber}/payments/counter` | `orders.collect_payment` | Record cash or UPI at the counter (amount must equal the total) |
| POST | `/api/v1/admin/orders/{orderNumber}/handover` | `orders.hand_over` | Verify code and complete |
| GET / PUT | `/api/v1/admin/ordering/status` | `orders.view` / `orders.pause` | Pause or resume new orders |
| WS | `/ws/orders` | session | Live updates |

Sensitive operations are rate-limited:

| Operation | Limit |
|---|---|
| place order | 10 / 10 min per customer |
| quote | 60 / min per client |
| handover attempts | 5 / 15 min per order |
| cancel / arrived | 10 / 10 min per customer |

## 5. Frontend

- **Cart:** a store (`lib/cart.ts`, `useCart`). Add to Cart on item detail; "Add" on food cards for simple items; the header cart count.
- **Pages:** `/cart` (designed), `/checkout` (designed), `/orders/[orderNumber]` (tracking; designed), account order detail (reuses tracking), `/admin/orders` (designed board, detail drawer, cash, handover).
- **Placement:** checkout is customer-only. A guest is sent to OTP login and returns to `/checkout`.

## 6. Workflows as implemented

**Order status.**

```
PENDING_PAYMENT ─(verified capture, Phase 9)─► PLACED ─accept─► ACCEPTED ─start─► PREPARING ─ready─► READY ─code + paid─► COMPLETED
       │                                         │                 │                 │
       └─(payment failed: stays, may retry)       ├── customer cancel (unpaid) ─► CANCELLED
                                                  └────────── staff reject (reason) ──────► REJECTED
```

Every change locks the order row, appends `order_status_history` (actor, staff user, note), writes an audit entry after commit and pushes a WebSocket event.

The customer timeline shows the following steps. A rejected or cancelled order ends with that state, and the steps it never reached are marked "Not reached".

| Step | Status | Time shown |
|---|---|---|
| Order placed | PLACED | Placed time |
| Accepted by the kitchen | ACCEPTED | Accepted time |
| Preparing your food | PREPARING | When preparation started |
| Ready for pickup | READY | Ready time |
| Picked up | COMPLETED | Handover time (pickup code verified) |

**Cash at pickup.**
1. The customer chooses "Pay at pickup", and the order is created `PAY_AT_PICKUP` / `UNPAID`.
2. At the counter, staff with `orders.collect_payment` (Owner, Manager) choose Cash or UPI at the counter.
3. The server checks that the amount equals the total and records the payment:
   - `payments` row: CASH / UPI_AT_COUNTER, CAPTURED, `collected_by`, `collected_at`;
   - `payment_transactions` row: CASH_COLLECTION / SUCCESS / STAFF;
   - the order becomes `PAID`.
4. A second collection is refused, both by the service (`ALREADY_PAID`) and by the database (one success per order).

**Pickup handover.**
1. The tracking page shows the 6-digit code while the order is PLACED to READY.
2. Staff with `orders.hand_over` open "Handed over" on a READY, PAID order and type the code.
3. Wrong codes give `HANDOVER_CODE_INVALID`. Each one is counted in `pickup_details.handover_failed_attempts` and audited.
4. More than 5 attempts in 15 minutes give `HANDOVER_LOCKED`.
5. The correct code records `handed_over_at` / `handed_over_by` and completes the order. Reuse returns `ALREADY_HANDED_OVER`.

**Online payment (Phase 9: Razorpay Test Mode — see PAYMENTS.md; the groundwork is described below).**
- The pieces are in place: the `PaymentGateway` interface, `UnavailablePaymentGateway` (the only gateway registered), `VerifiedPaymentEvent` (refuses unverified input), and the idempotent `PaymentEventProcessor` (locks rows, deduplicates transactions, rejects amount mismatches, never downgrades a capture).
- Checkout refuses `ONLINE`, and the UI shows "coming soon".
- Phase 9 adds the Razorpay gateway, the signature-checked callback and the webhook endpoint (store first in `payment_webhook_events`, then process).

**Kitchen board.**
- `/admin/orders` has four columns: New, Preparing (ACCEPTED + PREPARING), Ready for pickup, and Picked up (today). It filters by self pickup, drive-in or scheduled, and has pause / resume.
- Drive-in arrivals are highlighted.
- Each order opens in a detail drawer, with reject, collect and handover dialogs.
- Kitchen staff see Accept, Start preparing, Mark ready and Handed over (for paid orders). They never see Reject, Collect or Pause; the API returns 403 for those anyway.

**Real-time.**
- `/ws/orders` accepts only an authenticated session from an allowed origin (verified: no session → refused; foreign origin → refused).
- Customers and staff re-read through REST on every event.
- Polling is the fallback: 20 s for customers, 15 s for the board, and again when the tab becomes visible.
- **Deployment note:** the reverse proxy must forward `/ws/orders` with the `Upgrade` / `Connection` headers.

## 7. Configuration needed before going live

Online ordering stays off (`accepting_orders = false`) until the owner sets these. Each one works when set and hides itself when not:

- **GST:** rate, and whether menu prices include GST.
- **Packaging:** the model (none, flat per order, or per item) and its value.
- **Timing:** prep time, slot interval, scheduling horizon and ORDERING hours.
- **Minimum order amount.**
- **Pickup point:** the restaurant address and phone, shown on tracking and checkout.
- **The menu itself.**
- **`HANDOVER_CODE_SECRET`:** at least 32 random characters, in the API environment.

## 8. Test results (final run, 12 Nov 2026)

All results come from the final production build, which includes the mobile layout fixes.

| Suite | Result |
|---|---|
| Backend (Maven, Testcontainers PostgreSQL) | 129 / 129 pass, including `OrderingApiTest` (30), `OrderUpdatesHandlerTest` and the V11 `MigrationTest` |
| TypeScript (`tsc --noEmit`) | Pass |
| ESLint | 0 problems |
| Vitest | 85 / 85 pass |
| Production build | Pass. `/dev/*` returns 404 and there are no dev chunks |
| Responsive e2e (390 / 768 / 1024 / 1440, including the filled cart, checkout and tracking pages) | 114 / 114 pass, 0 overflow, 0 small tap targets |
| Website e2e | 17 / 17 pass |
| Ordering e2e (customer cart → checkout → tracking; kitchen accept → prepare → ready → cash → handover; live updates) | 13 / 13 pass |
| Auth e2e (customer OTP, staff login, admin guard) | 14 / 14 pass |
| WebSocket handshake | Refused without a session, refused from a foreign origin, accepted from the site origin |

The e2e fixtures remove their own test data afterwards. After the run, the database held no test dishes, no temporary staff and no orders, and `accepting_orders = false`.

Screenshots are in `docs/design/screenshots/phase-6/`: `flows/` (from the ordering e2e), `responsive/` and `design-reference/`.

## 9. Fix made in Phase 7

`business_hours` and `menu_item_availability` times were shifted by +5:30 when Hibernate read or wrote them, because of `hibernate.jdbc.time_zone: UTC` on `time` columns. That affected ORDERING hours and dish availability windows. Both entities now bind `LocalTime` directly (`@JdbcTypeCode(SqlTypes.LOCAL_TIME)`). See [TABLE-BOOKING.md §8](TABLE-BOOKING.md).
