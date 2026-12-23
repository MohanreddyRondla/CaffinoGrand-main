# Phase 10 – Admin module completion, live dashboard and notification system: final report

Date: 2026-11-16. Scope: Menu, Customers, Settings, Reports, live Overview, staff notifications.
Companion documents: [PHASE-10-ADMIN-AUDIT.md](PHASE-10-ADMIN-AUDIT.md) (Step 1), [REPORTS.md](REPORTS.md),
[NOTIFICATIONS.md](NOTIFICATIONS.md), [FRONTEND.md](FRONTEND.md), [AUTH.md](AUTH.md) §11.

## 1. Summary

All six modules are built end to end (database → API → screen) and replace the former "coming soon" pages.

| Module | State | Notes |
|---|---|---|
| Menu management | Complete, except image upload | Categories, dishes, prices, availability, featured, archive / restore, search, sort, paging. No image storage exists, so no upload was improvised (§21). |
| Customer management | Complete (read-only by design) | Search, detail with orders, table bookings, hall enquiries and payments; Owner-only CSV export. |
| Business and system settings | Complete | Profile, restaurant and ordering hours, ordering, charges and GST, payment switches, policies, notification preferences. Table booking and party hall link to their existing setup screens. |
| Reports and analytics | Complete | Sales, orders, menu, table bookings, party hall, payments; five period presets plus custom; CSV export. |
| Live dashboard | Complete | Real figures, refreshed over the live channel without a reload. |
| Notification system | In-app complete | Stored, de-duplicated, pushed live, read state, preferences. SMS / email / WhatsApp delivery is **not** built: no provider is approved (§21). |

Nothing in `designs/` was touched. No dish, price, category, address, phone number, email or GSTIN was invented or
seeded.

## 2. Screenshots

`docs/design/screenshots/phase-10-admin-completion/` (41 files, all taken on the isolated test database with temporary
"E2E" data that was removed afterwards):

- Menu: `01-menu-empty-1440` … `06-menu-dish-unavailable-1440` (empty state, category dialog, item drawer, dish listed,
  website showing the dish unavailable).
- Overview and notifications: `07-overview-live-order-unpaid-1440`, `08-overview-after-cash-1440`,
  `09-notification-panel-1440`, `10-notifications-page-1440`, `31-notification-panel-390`.
- Customers: `11-customers-search-1440`, `12-customer-detail-orders-1440`, `13-customer-detail-payments-1440`.
- Settings: `14-settings-profile-1440` … `21-settings-policies-1440`, `32-settings-manager-read-only-1440`.
- Reports: `22-reports-sales-1440` … `27-reports-payments-1440`.
- Responsive: `30-<overview|menu|customers|reports|settings|notifications>-<390|768>`.
- Roles: `33-kitchen-notifications-1440`.

The report screenshots were taken before the last chart polish (a single day's bar is now capped in width and centred
instead of filling the panel); the journey passed again after that change.

## 3. Files

Backend (`apps/api/src/main/java/in/caffinogrand/api/`), new unless marked:

- `menu/web/AdminMenuDtos`, `AdminMenuController`; `menu/service/MenuAdminService`; edited repositories
  `FoodCategoryRepository`, `MenuItemRepository`, `MenuCustomizationRepository`.
- `customers/web/AdminCustomerDtos`, `AdminCustomerController`; `customers/service/CustomerAdminService`.
- `settings/web/AdminSettingsDtos`, `AdminSettingsController`; `settings/service/SettingsAdminService`.
- `analytics/web/ReportDtos`, `AdminReportController`; `analytics/service/ReportPeriods`, `ReportService`,
  `DashboardService`.
- `notifications/staff/StaffNotificationTopic`, `StaffNotificationComposer`, `StaffNotificationService`,
  `StaffNotificationListener`, `StaffNotificationsHandler`; `notifications/web/NotificationDtos`,
  `AdminNotificationController`; edited `notifications/domain/Notification` (dedupe key).
- `common/util/Csv` (new); edited `common/exception/GlobalExceptionHandler` (INVALID_PARAMETER),
  `audit/service/AuditActions`, `AuditService` (publishes `AuditRecorded`), new `audit/service/AuditRecorded`;
  edited `orders/realtime/WebSocketConfig`, `SecurityConfig` (`/ws/notifications`, staff only).
- Tests: `support/BusinessFixtures`, `web/MenuAdminApiTest`, `CustomerAdminApiTest`, `SettingsAdminApiTest`,
  `ReportsApiTest`, `StaffNotificationApiTest`, `StaffNotificationsHandlerTest`; edited `database/MigrationTest`.

Frontend (`apps/web/src/`):

- `lib/admin-menu.ts`, `admin-customers.ts`, `admin-settings.ts`, `admin-reports.ts`, `admin-notifications.ts`,
  `notification-stream.ts`.
- `app/admin/menu/{page,MenuBoard,ItemDrawer,CategoryDialog}.tsx`,
  `app/admin/customers/{page,CustomersBoard,CustomerDrawer}.tsx`,
  `app/admin/settings/{page,SettingsBoard,SettingsSections,NotificationPreferences}.tsx`,
  `app/admin/reports/{page,ReportsBoard}.tsx`, `app/admin/notifications/{page,NotificationsBoard}.tsx`,
  `app/admin/DashboardView.tsx`, `app/admin/page.tsx`.
- `components/admin/Charts.tsx`, `Notifications.tsx`; edited `AdminHeader.tsx`, `AdminShell.tsx`, `AdminParts.tsx`.
- Tests: `menu-board`, `customers-board`, `settings-board`, `reports-board`, `dashboard-view`, `notifications`;
  updated `admin-shell`, `dashboard`, `admin-refinements`, `src/test/setup.ts`.
- Browser tests: new `e2e/phase10-admin.mjs`; `e2e/fixtures.mjs` (`seedOwner`, `phase10Cleanup`,
  `resetLoginRateLimits`); `e2e/admin-shell.mjs` and `e2e/dashboard-check.mjs` updated only where they asserted the
  removed "coming soon" placeholders.

Documentation: this report, the audit, `REPORTS.md`, `NOTIFICATIONS.md`, and updates to `FRONTEND.md`, `AUTH.md`,
`ARCHITECTURE.md`, `design/COMPONENT-SPECS.md`, `database/DATABASE-SCHEMA.md`, `database/MIGRATION-GUIDE.md`.

## 4. Migrations

One, additive: `V16__staff_notifications.sql`.

- `notifications.dedupe_key` (nullable) and a partial unique index `(user_id, dedupe_key)`.
- Partial index for the unread inbox.
- New table `staff_notification_preferences (user_id, topic, enabled)`.
- Report indexes: `ix_orders_placed`, `ix_payments_captured`, `ix_refunds_processed`.

It changes no existing row. **It has been applied to the real database** (`caffino_grand`, now at v16, 41 tables) when
the dev backend was restarted at the end of the phase; Flyway reported "Successfully applied 1 migration".

## 5. Endpoints (all under `/api/v1/admin`)

| Endpoint | Permission |
|---|---|
| `GET menu/summary`, `GET menu/categories`, `GET menu/items`, `GET menu/items/{id}` | `menu.view` |
| `POST menu/categories`, `PUT menu/categories/order`, `PUT`/`DELETE menu/categories/{id}`, `POST menu/items`, `PUT menu/items/{id}`, `POST menu/items/{id}/archive`, `POST menu/items/{id}/restore` | `menu.manage` |
| `PATCH menu/items/{id}/availability` | `menu.toggle_availability` |
| `GET customers`, `GET customers/{id}`, `…/{id}/orders`, `…/{id}/table-bookings`, `…/{id}/hall-enquiries` | `customers.view` |
| `GET customers/{id}/payments` | `customers.view` and `payments.view` |
| `GET customers/export.csv` | `customers.export` |
| `GET settings` | `settings.view` |
| `PUT settings/profile`, `hours/{service}`, `ordering`, `charges`, `payments`, `policies` | `settings.manage` |
| `GET dashboard` | `dashboard.view` (each figure also needs the permission of its own screen) |
| `GET reports`, `GET reports/export.csv` | `reports.view` (payment report also `payments.view`) |
| `GET notifications`, `GET notifications/unread-count`, `POST notifications/{id}/read`, `POST notifications/read-all`, `GET`/`PUT notifications/preferences` | any signed-in staff member, own rows only |
| WebSocket `/ws/notifications` | staff session; server → client only |

## 6. Permission matrix

Existing permission codes only; no authorisation was weakened and no new permission was added.

| Capability | Owner | Manager | Kitchen |
|---|---|---|---|
| Menu: view / edit / availability | yes | yes | no (403, page → `/unauthorized`) |
| Customers: view | yes | yes | no |
| Customers: CSV export | yes | no (403, no button) | no |
| Settings: view | yes | yes (read-only) | no |
| Settings: change | yes | no (PUT 403) | no |
| Reports and export | yes | yes | no |
| Overview figures | yes | yes | orders board shortcut only |
| Notifications | all topics | topics they may view | order notifications only |

Verified in the browser for all three roles and in the API tests.

## 7. Dashboard metric definitions

Day = today in the restaurant time zone (Asia/Kolkata, from settings).

- **Today's orders:** orders with `placed_at` today. "In progress" = placed and not yet completed, cancelled or rejected.
- **Revenue today:** payments captured today (status CAPTURED, PARTIALLY_REFUNDED or REFUNDED, by `captured_at`) minus
  refunds completed today (PROCESSED, by `processed_at`). An unpaid, pending or failed payment is never revenue.
- **Table bookings today:** bookings for today, with guests and the number awaiting approval.
- **Open party enquiries:** new, quoted or date-holding enquiries.
- Lists: live orders, today's remaining bookings, open enquiries. Refreshed when the live channel reports a change.

## 8. Report definitions

Full definitions are in [REPORTS.md](REPORTS.md). In short: placed = `placed_at` in the period; billed = placed and not
CANCELLED / REJECTED; net sales = total of billed orders; collected = captured payments by capture time; refunds =
processed refunds by completion time; net collected = collected − refunds; average order value = net sales ÷ billed
orders. Periods: today, yesterday, last 7 days, last 30 days, custom. CSV cells are protected against spreadsheet
formula injection, and exports are audited.

## 9. Notification architecture

Details in [NOTIFICATIONS.md](NOTIFICATIONS.md).

1. Business actions already write an audit entry; `AuditService` now publishes an `AuditRecorded` event.
2. After the transaction commits, `StaffNotificationListener` composes a message (no customer personal data, no
   secrets) and picks recipients: active staff who hold the topic's view permission, have not switched the topic off,
   and are not the person who did it.
3. The row is stored first (`INSERT … ON CONFLICT (user_id, dedupe_key) DO NOTHING`), so a replayed webhook or retried
   request can never notify twice; only then is it pushed over `/ws/notifications`.
4. A staff member who is offline finds it waiting; read state is per person and survives sign-out.

There is no STOMP broker in this project; the existing plain WebSocket pattern was reused.

## 10. Test results

| Suite | Result |
|---|---|
| Backend, full (`mvnw test`, Testcontainers PostgreSQL + Redis) | 287 tests, 0 failures. 54 of them are new Phase 10 tests. Last full run was after the final Java change. |
| Frontend unit (Vitest) | 34 files, 303 tests, all pass (re-run after the final UI change) |
| TypeScript, ESLint, production build | clean |
| Browser: `phase10-admin.mjs` | 17 checks, 0 problems |
| Browser regression: `admin-shell.mjs` | 28 checks pass |
| Browser regression: `dashboard-check.mjs --assert` | pass |
| Browser regression: `kitchen.mjs` / `ordering.mjs` / `booking.mjs` / `party-hall.mjs` | 15 / 13 / 13 / 12 checks pass |

**Not run:** the online-payment browser suites (they need the fake Razorpay server), `a11y-sweep.mjs` and
`motion-check.mjs`. Payment behaviour is covered by the backend suite, which passed in full; no payment code was changed.

No existing assertion was weakened and no timeout was raised globally. Two existing browser scripts were edited only
where they asserted the removed placeholder pages.

## 11. Accessibility and responsive behaviour

- axe (WCAG A/AA) on the six screens at 1440 px: 0 violations.
- 390, 768 and 1440 px: no sideways scrolling, nothing off-screen; the notification panel fits a phone.
- Keyboard: the bell opens from the keyboard, Escape closes the panel and focus returns to the bell; dialogs and
  drawers trap and restore focus.
- Charts are an image with a text summary plus the same figures as a real (visually hidden) table.
- Found and fixed: the account menu button's accessible name did not contain its visible "Admin" line (WCAG 2.5.3) on
  every admin screen. It predates Phase 10.

## 12. Performance

- Lists are paged and searched on the server; the dashboard and each report are one request.
- Three indexes were added for the report date ranges (§4).
- The dashboard refetches on a live event rather than polling.
- **Not measured under load.** The real database is small (1 order, 99 customers), so no meaningful timing exists yet.

## 13. Security findings

- Every new endpoint is permission-checked on the server; hidden buttons are a convenience, not the control.
- Settings never return or accept provider credentials; the payment section shows provider health only. Verified in the
  browser (no credential or credential field on the page).
- Settings writes use a version check (stale edits get CONCURRENT_UPDATE) and are audited; audit payloads go through
  the existing secret-key guard.
- Customer and report CSV exports are permission-gated, audited and formula-safe. The orders CSV has no customer name.
- Notifications carry no customer personal data and are readable only by their owner.
- `/ws/notifications` requires a staff session and accepts no client messages.
- No open finding from this phase. The pre-existing, documented Razorpay full-refund issue is unchanged and still
  described in `PAYMENTS.md` and `payments/RAZORPAY-SUPPORT-EVIDENCE.md`; nothing here bypasses it.

## 14. Database fingerprint before and after

Files: `docs/database/PHASE-10-fingerprint-before.txt`, `PHASE-10-fingerprint-after.txt` (row count and hash for every
table; script `PHASE-10-fingerprint.sql`). The complete difference:

| | Before | After |
|---|---|---|
| `flyway_schema_history` | 15 rows | 16 rows (V16) |
| `staff_notification_preferences` | did not exist | 0 rows |
| Every other table (40) | – | identical count and hash |

The fingerprint was also identical after all browser testing and before the migration, which shows the tests never
touched the real database.

## 15. Order #28 and its payment history

Unchanged. Hashes before = after: order `d38d82f1…`, items `423e9d32…`, status history `3a092f19…`, payment
`5757281a…`, 4 transactions `e0d321e8…`, 8 refunds `d5f12b30…`, 7 webhook events `f8d99354…`. Audit log: 977 rows,
same hash.

## 16. Customers

Unchanged: 99 customers, 100 users, same hashes. No test-generated account was deleted or modified.

## 17. Online ordering, booking and party hall switches

Unchanged by this phase (`switches` line identical: `t|t|t|f|f|t|t|t`). **But note what "unchanged" means:** in the real
database `accepting_orders` was already `true` and `table_booking_enabled` was already `true` before Phase 10, which
differs from the brief. Ordering is unusable only because the menu is empty. See §21, decision 1.

COD and delivery remain disabled; delivery is shown as "Coming soon" and cannot be switched on from the screen.

## 18. Live Razorpay

Not activated. The `.env` key is a test-mode key (`rzp_test_…`) and was not changed. No key was displayed, logged or
placed in a report.

## 19. Real payment requests

None were made by the tests: backend tests use fakes, and the browser test API ran with `RAZORPAY_ENABLED=false` and
`PAYMENT_JOBS_ENABLED=false`.

One thing to know: the dev backend that is running now uses your normal `.env`, as it did before this phase, so
Razorpay (test mode) and its background jobs are on as they were. That is the pre-existing dev configuration, not a
change.

## 20. Temporary data and services

- `caffino_grand_e2e` was dropped; only `caffino_grand` and `postgres` remain.
- The test API and production web server were stopped. The dev backend (8080) and frontend (3000) are running again on
  the real database.
- Each browser run removed its own dishes, categories, staff and settings changes (verified 0 | 0 | 0 each time).
- Left behind, harmless: expired-on-their-own Redis session and rate-limit keys from the test runs; stale XML files in
  `apps/api/target/surefire-reports`.

## 21. Remaining limitations and owner decisions

1. **Ordering switch.** `accepting_orders` is `true` in the real database. The first real dish you add and mark
   available will be orderable on the website. If ordering must stay off, turn off "Accept online orders" in
   Settings → Ordering before adding dishes. I did not change it; it is your setting.
2. **Table booking** is likewise flagged on, and stays closed only because required rules are unset.
3. **Booking hours:** there is no Friday row (Saturday and Sunday for table booking, Saturday for the hall), although
   the brief mentions Friday hours. Nothing was changed.
4. **Dish and category images:** needs a storage decision (object store or a protected media volume) before upload can
   be built.
5. **SMS / email / WhatsApp notifications:** need an approved provider, sender ID and credentials. The settings screen
   shows these channels as not configured.
6. **Notification retention:** notifications are kept indefinitely; decide a retention period if wanted.
7. **Customer management is read-only** (no suspend, delete or edit), because no such rule exists in the domain.
8. **Unresolved Razorpay full-refund issue:** still open, still documented, untouched.
9. **Not done:** load testing, the payment browser suites, production deployment (none was performed).
