# Customer notifications — implementation report

Date: 2026-11-17.

Customers now receive in-app notifications about their orders, payments and refunds, table bookings and party
hall enquiries, and (only if they opt in) offers and announcements the Owner writes. They are created by the
server from real events, stored in the database, shown under a bell in the website header and on a new
My Account → Notifications page, and controlled by the Owner's switches and the customer's own preferences.

Verified by API tests, component tests, a production build, and a browser check on the demo database
(`apps/web/e2e/customer-notifications-check.mjs`, 16 checks). The browser check found two faults that the
other tests had missed; both are fixed (see §8).

## 1. How it works

The staff notification pipeline (Phase 10) already turned audited business events into stored in-app rows.
Customer notifications follow the same path, in a separate package (`notifications/customer`):

1. A change commits (order accepted, booking confirmed, quotation shared, refund completed…) and its audit event
   is recorded, as before. No order, booking, hall or payment code was changed.
2. After that commit, `CustomerNotificationListener` calls `CustomerNotificationService.notifyCustomer`.
3. `CustomerNotificationComposer` looks the record up by id, finds **its own customer** and writes the text.
4. One row is inserted for that customer, in its own transaction, if the restaurant has the topic on and the
   customer has not switched that kind off. The insert ignores a duplicate.

A failure here is logged and dropped; it cannot fail the order, booking or payment that caused it.

### Events that notify the customer

| Area | Events |
|---|---|
| Orders | placed · accepted · being prepared · ready · handed over · cancelled by the customer · could not be accepted (rejected) · not paid in time |
| Payments | payment received · payment failed · refund started · refund completed |
| Table bookings | request received (awaiting approval) · confirmed (at once, or on approval) · could not be confirmed (declined) · cancelled |
| Party hall | enquiry received · quotation shared · date held · booking confirmed · payment received / recorded · date hold ended · enquiry closed · booking cancelled · enquiry withdrawn |
| Offers | a message the Owner sends, to customers who opted in to that kind |

Each links to `/orders/{number}`, `/bookings/{number}` or `/party-hall/enquiries/{number}`. Enquiry and quotation
messages say that an enquiry is not a confirmed booking until the restaurant confirms it.

## 2. Database changes

`V18__customer_notifications.sql`, additive only (no existing row, column, constraint or index changes). It has
**been applied to the demo database only** (`caffino_grand_demo`, now at version 18). The business database is still at version 16; V17 and V18 apply the first time the backend is started on it.

| Object | Purpose |
|---|---|
| `notifications` (existing) | Customer rows reuse it exactly as staff rows do: `channel = IN_APP`, `user_id` = the customer, category `ORDER_UPDATES` / `BOOKING_UPDATES` / `MARKETING`, payload = topic, title, body, link; `read_at`; `dedupe_key` |
| `customer_inapp_preferences` (new) | Per customer and kind (14 kinds), `enabled`. No row = the default: updates on, promotional kinds off |
| `customer_notification_topics` (new) | The Owner's four switches: ORDERS, TABLE_BOOKINGS, PARTY_HALL, OFFERS. Four configuration rows, all on |
| `customer_announcements` (new) | What the Owner sent, when, and to how many |
| `ix_notif_customer_inbox` (new) | Partial index for a customer's visible notifications, newest first |

The suggested separate columns (`relatedOrderId`, `isRead`…) map onto what the table already has:
`related_entity_type` + `related_entity_id`, `read_at`, `created_at`. A notification the customer clears is
kept as `status = CANCELLED` and hidden, so a retried event cannot bring it back.

## 3. API endpoints

Customer (signed-in customer only; the customer is taken from the session, never from the request):

| Method and path | Purpose |
|---|---|
| `GET /api/v1/customers/me/notifications?unreadOnly&filter=ORDERS\|BOOKINGS\|OFFERS&page&size` | Own notifications, newest first, paged, with the unread count |
| `GET …/unread-count` | Unread count |
| `POST …/{id}/read` | Mark one read (404 for anyone else's) |
| `POST …/read-all` | Mark all read |
| `DELETE …/{id}` | Clear one (404 for anyone else's) |
| `GET …/preferences`, `PUT …/preferences` | Own preferences and channel availability |

Admin:

| Method and path | Permission | Purpose |
|---|---|---|
| `GET /api/v1/admin/customer-notifications` | `settings.view` | Switches, channel availability, opted-in audience sizes, recent announcements |
| `PUT …/topics` | `settings.manage` (Owner) | Switch a kind on or off |
| `POST …/announcements` | `settings.manage` (Owner) | Send an offer or announcement to customers who opted in |

There is no endpoint that creates a notification for a customer directly.

## 4. Customer UI

- **Bell in the header** (signed-in customers, every screen size, next to the cart): unread badge; a short ring
  when something new arrives. Opens a panel (a sheet under the header on phones): heading, unread count, "Mark
  all as read", All / Unread, the six latest notifications with icon, text, time and a clear button, an empty
  state, and "View all notifications". Closes on Escape, a press outside, or a page change.
- **My Account → Notifications** (new page, in the account navigation and on the account home): history with
  All / Unread / Order updates / Booking updates / Offers, mark all as read, clear, "Show more", loading
  skeleton, empty states, toasts. No website footer, like the rest of the account area.
- **My Account → Settings → Notification preferences** (new card): 14 switches in four groups (order, booking,
  party hall, offers), explicit save of only what changed, and a "Where you receive them" block.
- **Real time:** the customer site has no live connection, so the unread count is checked every 30 seconds
  while the tab is visible, at once when the tab becomes visible or the connection returns, one request at a
  time, and stopped on sign-out or unmount. When it changes, open lists reload. Times are shown in the
  visitor's own time zone ("5 min ago", "Yesterday, 7:30 PM").
- Motion is CSS only (Framer Motion is not installed) and off with reduced motion.

## 5. Admin settings integration

Admin → Settings → Notifications has two new cards beside the existing staff ones:

- **Customer notifications:** a switch per kind with an explicit Save. A kind that is off creates no customer
  notifications (enforced in the insert, not only in the UI); the customer's settings page then shows that group
  as "Paused by the restaurant". Managers see it read-only.
- **Send an offer or announcement:** kind, title, message, optional page on this website. It shows how many
  customers have opted in to that kind, cannot be sent to nobody or while offers are off, asks for confirmation
  naming the audience, and lists what was sent recently.

## 6. Delivery channels

| Channel | State | Why |
|---|---|---|
| In-app | Available | Built here |
| Email | Unavailable | No email provider has been chosen or configured |
| SMS | Unavailable | The only SMS use is login codes; no provider is set up for customer updates |
| Browser push | Unavailable | No push service or keys exist |

Nothing is sent, attempted or recorded as sent through the unavailable channels. They are shown as
"Not available" to customers and "Unavailable" to the Owner. No provider credential is stored, shown or accepted
anywhere in these screens. The older WhatsApp / SMS / email preference table on the customer Settings page is
kept (it stores consent for later) and now says those channels are not sending yet.

## 7. Security and privacy

- Every read and change is scoped by the session's user id; another customer's notification is "not found".
  Staff cannot use the customer endpoints and customers cannot use the staff or admin ones (tested).
- The recipient is the stored record's own customer; nothing in a request chooses who is notified. A record with
  no customer account behind it (a staff-created order) notifies nobody.
- Text contains the order / booking / enquiry number, what happened and, where useful, an amount or a time. It
  never contains a name, phone number, address or payment detail; the reason staff type when declining is not
  copied to the customer (tested).
- Duplicates are impossible at the database level: `(user_id, dedupe_key)` is unique and the insert ignores a
  conflict, including for a notification the customer has cleared (tested).
- Promotional notifications are created only for customers who switched that exact kind on; switching "offers"
  on is not consent to "new dishes"; switching it off stops the next one (tested). Order, booking and hall
  updates are not treated as promotional.
- Preference and announcement requests are validated (known keys only; link must be a path on this site).
- Changes to the Owner's switches, announcements sent and a customer's preference changes are audited.

## 8. Test results

| Check | Result |
|---|---|
| Backend, full suite | 301 tests, 0 failures (13 new in `CustomerNotificationApiTest`) |
| Migration test | passes with V18 and the three new tables |
| Frontend unit suite | 383 tests in 39 files, all pass (14 new) |
| TypeScript, ESLint | clean |
| Production build | passes (`/account/notifications` built) |
| Browser check on the demo site | 16 checks, 0 problems |

Browser check, signed in as an existing demo customer and as the Owner:
- the bell is in the header; preferences show updates on, booking reminders "not available", and only in-app "On";
- the Owner's card shows four switches, channels Available / Unavailable ×3 and no key field; an announcement is
  sent only after a confirmation that names the audience ("Send to 1 customer?");
- **the customer's badge rose in 10–13 seconds with no refresh, and the bell rang**;
- the panel opens under the bell (400px) on desktop and as a sheet under the header at 320, 375 and 430px, with
  no sideways scroll and no overlapping header icons; Escape closes it;
- My Account → Notifications at 1440 and 375px: five filters, newest first, no website footer;
- the Offers filter, Mark all as read and clearing work; accessibility scan (WCAG A/AA) of the open panel and the
  page: no violations.

Faults the browser check found, both fixed:
1. **The Notifications page stayed on its loading skeleton.** A guard that stops a list reloading after its own
   change also cancelled the first load when React mounts effects twice (development). A test now reproduces it.
2. **On phones the panel overlapped the header by about 30px** on the homepage, where the header is taller. The
   panel now measures where the header ends.

What the check left in the demo database: two test announcements in the Owner's "Recently sent" list. The
customer's "Special offers" switch was put back to off (confirmed after a reload) and the test notifications
were cleared. No order, booking, enquiry or payment was created.

The 18 scenarios in the brief:

| # | Scenario | Covered by |
|---|---|---|
| 1–4 | Order placed, accepted, preparing, ready | API test, through the real order endpoints |
| 5 | Handed over | API test, from the stored order's event (the endpoint needs a pickup code) |
| 6–7 | Booking submitted, confirmed, declined | API test, through the real booking endpoints |
| 8–9 | Hall enquiry, quotation, confirmation | API test, from stored enquiry events (not through the hall endpoints) |
| 10–12 | Mark read, mark all read, delete | API test and component tests |
| 13 | Update preferences | API test and component test |
| 14 | Promotions respect consent | API test |
| 15 | One customer cannot access another's | API test |
| 16 | Badge updates | Component test (poll, arrival, lower count, cleanup) and the browser check (no refresh) |
| 17 | Mobile and desktop layouts | Browser check at 320, 375, 430 and 1440px |
| 18 | Unavailable providers never report success | API and component tests: channels are false; nothing is sent |

Existing tests changed, and why:
- `StaffNotificationApiTest`: its row-count helper now counts staff rows only, because the customer who places
  an order now gets a row of their own. Its assertions are unchanged.
- `MigrationTest`: version list and table list include V18 and the three new tables.
- `account.test.tsx`: the account home now has five sections (Notifications added), not four.

## 9. Remaining limitations

1. **Order, booking and hall notifications were not produced in the browser check** (it creates no orders or
   bookings in the demo); they are covered by the API tests. The browser check used an announcement.
2. **V17 and V18 are not applied to the business database yet**; they apply at its next backend start.
3. **In-app only.** Email, SMS and browser push need a provider decision and server configuration.
4. **Not implemented because the product has no such event:** booking reminders (listed in preferences as
   "Not available yet"), booking rescheduled, "restaurant requests additional information", hall event details
   updated. Each needs its own feature first.
5. **Refund failed** is not sent to the customer (it is a staff matter until resolved).
6. **Polling, not push:** a new notification can take up to 30 seconds to show on an open page.
7. **Party hall events** were tested from stored records rather than through the hall staff endpoints.
8. **No bell on the compact mobile app bar** used by inner pages (menu, account, booking): there the
   notifications are reached from My Account. The bell is in the full header.
9. Clearing is per notification; there is no "clear all".
10. Counter payments collected at pickup do not notify the customer.

## 10. Files

Backend (new): `db/migration/V18__customer_notifications.sql`; `notifications/customer/`
`CustomerNotificationTopic`, `CustomerNotificationKey`, `CustomerNotificationComposer`,
`CustomerNotificationService`, `CustomerNotificationListener`; `notifications/web/`
`CustomerNotificationDtos`, `CustomerNotificationController`, `AdminCustomerNotificationController`;
test `web/CustomerNotificationApiTest`. Changed: `audit/service/AuditActions` (three action names);
tests `StaffNotificationApiTest`, `MigrationTest`.

Frontend (new): `lib/customer-notifications.ts`; `components/notifications/` `CustomerNotificationBell`,
`NotificationParts`, `customer-notifications.test.tsx`; `app/account/notifications/` `page`, `NotificationsView`;
`app/account/settings/NotificationPreferencesCard`; `app/admin/settings/CustomerNotificationSettings`.
Changed: `components/layout/CustomerHeader`, `components/account/AccountContext`, `app/account/AccountOverview`,
`app/account/settings/SettingsView`, `app/admin/settings/SettingsBoard`, `app/globals.css`; test
`app/account/account.test.tsx`.
