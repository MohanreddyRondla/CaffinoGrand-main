# Reports and dashboard: what every figure means (Phase 10)

Every figure on **Admin → Overview** and **Admin → Reports** is an aggregate computed by PostgreSQL over the real
order, booking, enquiry, payment and refund rows. Nothing is estimated, sampled, cached or stored a second time, and
the browser only formats what the API returns. If a request fails, the screen shows an error and a retry; a failure
is never shown as zero.

Code: `apps/api/.../analytics/service/ReportService.java`, `DashboardService.java`, `ReportPeriods.java`.

## 1. Time

| Rule | Detail |
|---|---|
| Time zone | The restaurant's own zone, `restaurant_settings.timezone` (**Asia/Kolkata**), never the server's. |
| Business day | Midnight to midnight in that zone. An order at 00:30 IST belongs to the new day, although it is still the previous day in UTC. |
| Period | Whole days, both ends included: Today, Yesterday, Last 7 days, Last 30 days, or a custom range (up to 366 days, not in the future). |
| Storage | All timestamps are stored in UTC; the period is converted to exact instants `[start, end)` before querying. |

Tested to the second: an order at 23:59:59 on 4 October IST is not in 5 October's report; one at 00:00:00 is.

## 2. Which day a record belongs to

| Record | Day it is counted on | Column |
|---|---|---|
| Order | The day it was **placed** | `orders.placed_at` |
| Payment | The day the money was **received** | `payments.captured_at` |
| Refund | The day it **completed** | `refunds.processed_at` (status `PROCESSED`) |
| Table booking | The day **of the booking** | `table_bookings.starts_at` |
| Party hall enquiry | The day it was **received** | `party_hall_bookings.created_at` |
| Party hall payment | The day it was **received** | `booking_payments.received_at` |

An online checkout that was never paid has no `placed_at`. It is not an order and appears in no order figure.

## 3. Sales

| Figure | Definition |
|---|---|
| **Orders placed** | Orders with `placed_at` in the period, including ones later cancelled or rejected. |
| **Billed orders** | Placed orders that are **not** cancelled or rejected. |
| **Gross sales** | Items + GST + packaging of billed orders (`subtotal + tax + packaging`). |
| **Discounts** | Coupon discounts on billed orders. |
| **Net sales** | Gross sales − discounts (= the totals of billed orders). **This is what orders came to, not money received.** |
| **Collected** | Payments for food orders whose money was received in the period: status `CAPTURED`, `PARTIALLY_REFUNDED` or `REFUNDED`, by `captured_at`. |
| **Refunds** | Refunds for food orders that completed in the period. |
| **Net collected** ("Revenue") | Collected − refunds. |
| **Average order value** | Net sales ÷ billed orders. Shown as "—" when there are no billed orders (not 0). |
| Pickup split | Billed orders by Self pickup / Drive-in pickup. Delivery is not available. |
| Payment methods | Collected money by method (online, cash at pickup, UPI at the counter). |

Rules that keep the money right:

- **An order total is never revenue by itself.** Revenue comes only from payment rows whose money was received. Unpaid
  (pay at pickup, not yet collected), pending (`CREATED`), authorised-only, failed and closed payments count as nothing.
- **A refund is counted once**, from the refund row, on the day it completed. The payment's own "refunded so far"
  total (`payments.amount_refunded`) is never added on top. A pending or failed refund has moved no money and is not
  counted.
- A payment captured today for an order placed yesterday is today's money and yesterday's order.

## 4. Orders and menu

| Figure | Definition |
|---|---|
| Orders by status / by pickup type | Orders placed in the period. |
| Completed, in progress, cancelled, rejected | By the order's current status. |
| Popular dishes, best sellers, items sold, sales by category | Order lines of **billed** orders. Quantity and line totals are the snapshots taken when the order was placed, so later price changes do not alter history. |
| A renamed dish | One row, under its current name (grouped by the dish, not by the name on the old order). |
| Dishes with no sales | Dishes on the menu (not archived) with no line on a billed order in the period. First 50 listed, with the total. |

## 5. Table bookings

| Figure | Definition |
|---|---|
| Bookings | Bookings whose date falls in the period, in any status. |
| Awaiting approval, confirmed, seated, completed, cancelled, declined, no-shows | By status. A booking awaiting approval is **not** counted as confirmed or completed. |
| Guests expected | Guests on confirmed, seated and completed bookings. |
| Guests served | Guests on seated and completed bookings. |
| Trend | Confirmed, seated and completed bookings and their guests per day. |

## 6. Party hall

| Figure | Definition |
|---|---|
| Enquiries received, new, quotations sent, dates held, confirmed, completed | Enquiries received in the period, by current status. |
| Lost | Rejected, cancelled or expired. |
| Received | Party hall payments received in the period, less their refunds. Online hall payments are counted once, through their hall payment row. |
| Outstanding | Quoted amount not yet received on **confirmed** events, **as it stands now** (not limited to the period). |

## 7. Payments (needs `payments.view` as well as `reports.view`)

| Figure | Definition |
|---|---|
| Successful payments / amount | Money received in the period, across food orders and the party hall (including hall payments recorded by staff). |
| Failed, pending | Payment attempts created in the period that failed, or are still waiting. |
| Refunds completed / amount | Refunds that completed in the period. |
| Refunds in progress | Refunds waiting now. Refunds that failed: created in the period and failed. |
| Reconciliation | The last check against the payment provider, how many issues it found, and how many checks in the period found issues. |

## 8. Overview (today)

| Card | Definition |
|---|---|
| **Today's orders** | Orders placed today, excluding cancelled and rejected ones. Below it: orders in progress now (new, accepted, preparing, ready). |
| **Revenue today** | Money received today (order and party hall payments captured today, plus party hall payments staff recorded today) − refunds completed today. It is money in, not the value of today's orders. |
| **Table bookings today** | Bookings for today that are awaiting approval, confirmed, seated or completed. Cancelled, declined and no-show bookings are not counted. Below it: guests today and bookings awaiting approval. |
| **Open party enquiries** | Enquiries that are new, quoted or holding a date, whatever their date. Confirmed, completed and lost enquiries are not open. |

Lists: up to six orders in progress, today's bookings still to come, and open enquiries.

A card or list the staff member has no permission for is not sent by the API and is not shown (never a zero). The
overview refreshes every minute, when the tab becomes visible, and immediately when the orders channel reports a change.

## 9. Exports

`GET /api/v1/admin/reports/export.csv?report=…` builds the CSV on the server for the same period and with the same
rules. Exports contain business figures only: no customer names, phone numbers or payment-provider identifiers. Every
cell is protected against spreadsheet formula injection (a cell starting with `=`, `+`, `-` or `@` is written as text;
plain numbers such as `-70.00` are left as numbers). Each export is recorded in the audit log with the report, period
and row count.

## 10. Performance

- Each figure is one indexed aggregate; no list is loaded to be counted, and there is no N+1 query.
- V16 added three partial indexes for the columns the reports filter on: `orders(placed_at)`,
  `payments(captured_at)` and `refunds(processed_at) WHERE status = 'PROCESSED'`. Bookings and enquiries already had
  suitable indexes.
- Nothing is cached, so the overview and reports always show what is in the database now.
