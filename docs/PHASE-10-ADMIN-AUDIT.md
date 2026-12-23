# Phase 10 – implementation audit (Step 1)

Written before any Phase 10 code change. It records what already exists, what is extended, what is new, and what in the
real environment differs from the brief.

## 1. What already exists

| Area | Exists | Missing |
|---|---|---|
| Menu | Tables `food_categories`, `menu_items`, `menu_customizations`, `menu_item_availability` (V4); entities and repositories; the public menu API; server-side repricing and availability checks in `OrderPricing` (cart quote and checkout both re-price, so an unavailable dish can never be bought). Permissions `menu.view`, `menu.manage`, `menu.toggle_availability` (Owner, Manager). | Any admin API or screen. `/admin/menu` is a "coming soon" page. |
| Customers | `customers`, `customer_addresses`, own-data APIs (`/customers/me/**`). Orders, table bookings and hall enquiries carry `customer_id`. Permissions `customers.view` (Owner, Manager) and `customers.export` (Owner). | Any admin API or screen. |
| Settings | `restaurant_settings` (one row) and `business_hours` (RESTAURANT, ORDERING, TABLE_BOOKING, PARTY_HALL). Table-booking rules, hours and tables: `BookingSetupService` (`/admin/table-booking/**`). Hall details, slots, packages and rules: `HallSetupService` (`/admin/party-hall/setup/**`). Pause / resume ordering (`orders.pause`). Permissions `settings.view` (Owner, Manager), `settings.manage` (Owner). | Business profile, restaurant and ordering hours, ordering options, tax and charges, payment switches, a settings screen. |
| Reports | Permission `reports.view` (Owner, Manager). The `analytics` package is empty. | Everything. |
| Dashboard | The page and its `StatCard` / `AdminPanel` parts (figures show "—"). Permission `dashboard.view`. | A backend aggregate. |
| Notifications | Table `notifications` (V8) with channel `IN_APP`, category `STAFF_ALERT`, `payload` (jsonb), `related_entity_*`, `read_at`; entity and repository. `OrderEvents` publishes order changes after commit. | A service, staff API, delivery, and a bell in the header (deliberately hidden until it works). |
| Real time | Plain WebSocket `/ws/orders` (session cookie, allowed origins, per-connection authorisation, server → client only). | **There is no STOMP broker in this project.** Phase 10 reuses the plain WebSocket pattern instead of adding STOMP. |
| Images | `image_url` columns only. No upload or object storage. | See §4. |
| Charts | No charting library. | Charts are built as accessible SVG/CSS with existing tokens (no new dependency). |
| Audit | `AuditService` (append-only `audit_logs`, secret-key guard). | New action names for menu, settings and notifications. |
| Tests | 34 backend test classes on Testcontainers (PostgreSQL 17, Redis 8), Vitest unit tests, CDP browser scripts that refuse to run unless `E2E_DB` names an isolated database. | Tests for the new modules. |

Approved designs exist for all four pages (`designs/3 - Admin Dashboard.html`: Customers, Menu, Reports, Settings, and the
"Add menu item" drawer, spec §4.15). They are followed; additions without a design reuse existing admin components.

## 2. Schema changes that are really needed

Only one migration, `V16__staff_notifications.sql`:

- `notifications.dedupe_key` + a partial unique index `(user_id, dedupe_key)`: the same event can never notify the same
  person twice (webhook replays, retried requests).
- A partial index for the unread list `(user_id, created_at DESC) WHERE channel = 'IN_APP' AND read_at IS NULL`.
- `staff_notification_preferences (user_id, topic, enabled)`: the existing preference table is customer-only and its
  check constraint forbids `IN_APP`, so staff preferences cannot be stored there.

Menu, customers, settings, reports and the dashboard need **no** schema change. Indexes for reports are added only if a
query plan shows the need.

## 3. Permission mapping (existing codes only; nothing is weakened)

| Module | View | Change |
|---|---|---|
| Menu | `menu.view` | `menu.manage`; availability switch `menu.toggle_availability` |
| Customers | `customers.view` | none (read-only); CSV export `customers.export` (Owner) |
| Settings | `settings.view` | `settings.manage` (Owner) |
| Reports | `reports.view` | CSV export also `reports.view`; payment report additionally needs `payments.view` |
| Dashboard | `dashboard.view`; each figure also needs the permission of the screen behind it | – |
| Notifications | any signed-in staff member, own rows only; each topic is sent only to staff holding the matching `*.view` permission | own read state and preferences |

## 4. Decisions

1. **Dish and category images:** there is no upload or storage infrastructure, so none is improvised. Phase 10 does not
   add image upload. The deployment needs an object store (or an Nginx-served, write-protected media volume) with type and
   size validation before this can be built; it is listed for the Owner in the final report.
2. **Deleting:** dishes are archived (`archived_at`), never deleted, because order lines reference them. A category can be
   deleted only when it has never held a dish; otherwise it is deactivated.
3. **Customer management is read-only.** No suspension, deletion or phone editing exists in the domain rules, so none is
   exposed.
4. **Charts** are drawn with SVG and existing tokens.

## 5. Differences between the brief and the real database (nothing was changed)

Read from `caffino_grand` on 2026-11-16, before any Phase 10 change:

| Brief says | Database says |
|---|---|
| Online ordering is OFF | `restaurant_settings.accepting_orders = true`, with no ORDERING hours and an empty menu. Ordering is only unusable because there are no dishes. **The first dish created in the real admin would be orderable on the website.** |
| Online table booking is disabled | `table_booking_enabled = true`; booking stays closed only because required rules are unset. |
| Existing Friday booking hours | TABLE_BOOKING hours exist for Saturday (08:00–16:00) and Sunday (09:20–18:30 next day). There is no Friday row. PARTY_HALL has a Saturday window. |
| Party hall not configured | The hall has `max_guests = 15` and one package. |
| WebSocket/STOMP | Plain WebSocket only. |

These are reported, not corrected: changing them is the Owner's decision.

## 5a. Found during the work

- The account menu button's accessible name did not include its visible "Admin" line (WCAG 2.5.3), on every admin
  screen. It predates Phase 10 (it came with the "Admin" label move) and was found by the Phase 10 browser check; the
  name is now "Account menu for <name>, Admin".
- A stale `.next/dev/types` folder left by the dev server breaks `npm run build` type checking. It is a generated cache;
  delete it before a production build.

## 6. Safety baseline

- A read-only fingerprint (row count and hash per table, plus Order #28 and its payment, transaction, refund and webhook
  rows) was taken before the first change and is repeated at the end (final report).
- Browser tests run only against `caffino_grand_e2e` (the existing guard in `e2e/fixtures.mjs`).
- Backend tests run on throw-away Testcontainers databases and never use the keys in `.env`.
