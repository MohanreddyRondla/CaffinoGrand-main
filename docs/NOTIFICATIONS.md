# Staff notifications (Phase 10)

In-app notifications for the Owner, Managers and Kitchen staff: the bell in the admin header and app bar, the
notifications page (`/admin/notifications`), and per-person preferences.

Code: `apps/api/.../notifications/staff/`, `notifications/web/AdminNotificationController.java`,
`apps/web/src/components/admin/Notifications.tsx`, `src/lib/notification-stream.ts`.

## 1. How a notification comes to exist

```
business change commits ──▶ audit entry saved (as before) ──▶ AuditRecorded event (after that commit)
                                                                  │
                                              StaffNotificationService.notifyStaff
                                                                  │
                          1. choose recipients + INSERT one row each (own transaction)
                                                                  │  commit
                          2. push each stored row to that person's open connections (/ws/notifications)
```

- Every operational event was already recorded by `AuditService` **after** its business transaction commits.
  Phase 10 publishes one event from that single place. Order, booking, party hall and payment code is unchanged and
  does not know notifications exist.
- **Persist first, then deliver.** The rows are committed before anything is pushed. If the push fails, or the staff
  member is offline, the notification is still there the next time they open the admin.
- A failure in notification code is logged and dropped. It can never fail an order, a booking or a payment.
- There is **no endpoint that creates a notification**. The browser can only read, mark as read and set preferences.

## 2. Events

| Topic (permission needed) | Event | Notification |
|---|---|---|
| **Orders** (`orders.view`) | Order placed | "New order #41" · pickup type, items, total, how it is paid |
| | Accepted / ready / handed over | "Order #41 accepted" / "is ready" / "handed over" |
| | Cancelled by the customer | "Order #41 cancelled" |
| | Customer arrived | "Customer arrived for order #41" |
| **Payments** (`payments.view`) | Online payment verified | "Payment received for order #41" · amount |
| | Cash / UPI collected at the counter | "Payment received for order #41" · amount and method |
| | Online payment failed | "Payment failed for order #41" |
| | Refund completed / failed | "Refund completed for order #41" / "Refund failed … needs attention" |
| | Amount mismatch, payment on a closed enquiry | "Payment needs attention" |
| **Table bookings** (`table_bookings.view`) | Booking created | "New table booking #7" or "Booking #7 is awaiting approval" · date, time, guests |
| | Approved / cancelled | "Booking #7 confirmed" / "cancelled" |
| **Party hall** (`party_hall.view`) | Enquiry received | "New party hall enquiry #3" · event, date, guests |
| | Quotation accepted (date held) | "Quotation accepted for enquiry #3" |
| | Advance or balance received (online or recorded by staff) | "Advance received …" / "Payment received for enquiry #3" |
| | Confirmed / withdrawn | "Enquiry #3 confirmed" / "withdrawn" |
| | Date hold expired | "Enquiry #3 needs attention" |
| **System** (`settings.manage`, Owner) | Reconciliation found issues | "Payment reconciliation found 2 issues" |
| | Payment provider message failed its signature check | "A payment provider message was rejected" (at most one per hour) |

Events that are not notified: sign-ins, menu and settings edits, failed pickup codes, and reconciliation runs that found
nothing.

## 3. Who receives one

Active staff who

1. hold the topic's permission (Kitchen staff hold `orders.view` only, so they get order notifications and nothing else),
2. have not switched the topic off in their preferences, and
3. did not perform the action themselves (the Manager who accepts an order is not told that the order was accepted).

Recipients are chosen and their rows inserted in one SQL statement.

## 4. Never twice

`notifications.dedupe_key` + the unique index `(user_id, dedupe_key)` (V16). The key is the event and the record it is
about (for example `payment.captured:<payment id>`), and the insert uses `ON CONFLICT DO NOTHING`. A replayed webhook,
a retried request or two concurrent deliveries therefore cannot notify the same person twice. The database enforces it,
not application memory.

(Webhook replays do not even reach this point: payment events are applied idempotently upstream.)

## 5. What is stored

One row per recipient in the existing `notifications` table (V8): `channel = IN_APP`, `category = STAFF_ALERT`,
`template_code` = the event, `payload` = `{ topic, title, body, link }`, `related_entity_*` = the order, booking,
enquiry or payment, `read_at`. They survive a browser refresh, signing out and in, and a server restart.

**Privacy:** the text is built on the server from the stored record. It contains the order, booking or enquiry
number, what happened, and amounts the recipient may already see on that screen. It never contains a customer's name,
phone number or address, an OTP, or any payment credential or provider identifier.

## 6. Reading (own notifications only)

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/admin/notifications?unreadOnly=&page=&size=` | Own notifications, newest first, with the unread count |
| `GET /api/v1/admin/notifications/unread-count` | Unread count |
| `POST /api/v1/admin/notifications/{id}/read` | Mark one of your own as read (404 for anyone else's) |
| `POST /api/v1/admin/notifications/read-all` | Mark all of your own as read |
| `GET` / `PUT /api/v1/admin/notifications/preferences` | Your topics: which your role can receive, which are switched on |

Every query is scoped by the user id from the session, never from the request. If a role later loses a permission,
that person's old notifications of that topic are no longer listed or counted.

## 7. Live delivery

`/ws/notifications`: a plain WebSocket like the existing `/ws/orders` (this project has no STOMP broker).

- The handshake needs a staff session cookie and an allowed origin (the CORS list), which blocks cross-site use.
- There are no subscriptions or destinations a client could choose: a connection belongs to the user of its session,
  and a notification goes only to the connections of the person it was stored for.
- Incoming messages are ignored.
- Message: `{ "type": "notification.created", "notification": {…}, "unread": 3 }`.
- The browser re-reads the unread count and list from the REST API after every reconnect, when the tab becomes visible,
  and once a minute, so the bell is right even where WebSockets are blocked.

## 8. Preferences and channels

- Each staff member switches their own topics on or off (default: on), on the notifications page and in
  Settings → Notifications. Only topics their role can receive are offered; the server refuses any other.
- **Channels:** only in-app delivery exists. SMS, email and WhatsApp are reported as "Not configured" in
  Settings → Notifications: no provider has been chosen, approved or paid for, so nothing is sent by those channels.

## 9. Limits

- Delivery runs inside one API instance (like the orders channel). With more than one instance, a staff member connected
  to a different instance sees the notification on the next poll (within a minute), not instantly.
- Notifications are not deleted automatically. A retention period is a business decision.
