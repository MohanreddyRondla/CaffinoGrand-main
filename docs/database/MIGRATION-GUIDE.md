# Migration guide

Flyway owns the schema. Hibernate only validates it (`spring.jpa.hibernate.ddl-auto=validate`), and the API refuses to start if an entity and its table disagree.

## Current migrations

| Version | File | Contents |
|---|---|---|
| V1 | `V1__baseline.sql` | Extensions `citext` and `btree_gist` |
| V2 | `V2__identity_and_access.sql` | `set_updated_at()` trigger function; users, roles, permissions, user_roles, role_permissions, customers, customer_addresses, customer_notification_preferences, staff, verification_codes |
| V3 | `V3__restaurant_configuration.sql` | restaurant_settings, business_hours, restaurant_tables, party_halls, party_hall_packages |
| V4 | `V4__menu.sql` | food_categories, menu_items, menu_customizations, menu_item_availability |
| V5 | `V5__orders_and_coupons.sql` | coupons, orders (+ sequence), order_items, order_item_customizations, order_status_history, pickup_details, coupon_redemptions |
| V6 | `V6__reservations.sql` | table_bookings (+ sequence), table_booking_tables (`ex_tbt_no_overlap`), table_booking_history, party_hall_bookings (+ sequence, `ex_phb_no_overlap`), party_hall_booking_history |
| V7 | `V7__payments.sql` | payments, payment_transactions, refunds (+ refund-total trigger), payment_webhook_events, order-paid guard trigger, booking_payments (+ advance sync trigger) |
| V8 | `V8__notifications_reviews_audit.sql` | notifications, reviews, audit_logs (+ append-only trigger) |
| V9 | `V9__seed_roles_permissions.sql` | Roles, permissions and role-permission grants |
| V10 | `V10__seed_restaurant_configuration.sql` | Settings row and placeholder party hall |
| V11 | `V11__ordering.sql` | Ordering: checkout fingerprint, drive-in vehicle type, handover attempt count |
| V12 | `V12__party_hall_enquiries.sql` | Party hall: hold length setting, quotation note, date-hold expiry, paid-in-full rule for confirmation |
| V13 | `V13__online_payments.sql` | Razorpay (Phase 9): hall balance purpose, one Razorpay order per food order, one open hall attempt, refund source / retry tracking and state checks, hall partial refunds (`booking_payments.refunded_amount`, `sync_hall_advance_paid` redefined), `payment_reconciliation_reports` |
| V14 | `V14__payment_actor_checks.sql` | Correction to V13: drops `ck_refunds_staff_actor` and `ck_prr_manual_actor`, which conflicted with the existing `ON DELETE SET NULL` user links (removing a staff account would fail). The actor is still always recorded by the application and in the audit log |
| V15 | `V15__refund_provider_error.sql` | Phase 9 verification: `refunds.provider_error` (jsonb) — Razorpay's sanitised error detail (HTTP status, code, description, source, step, reason, field) kept on FAILED refunds only (`ck_refunds_provider_error`) |
| V16 | `V16__staff_notifications.sql` | Phase 10, additive only: `notifications.dedupe_key` with the partial unique index `ux_notif_dedupe (user_id, dedupe_key)` (one staff notification per person and event) and `ix_notif_inbox_unread`; new table `staff_notification_preferences` (per staff member and topic); report indexes `ix_orders_placed`, `ix_payments_captured`, `ix_refunds_processed`. The manual rollback is written at the top of the file |

## Rules

1. **Never edit an applied migration.** Flyway checks checksums (`validate-on-migrate: true`), so editing an applied file stops the app from starting. Every change goes in a new file.
2. **Naming:** `V{next}__{snake_case_description}.sql`. Versions are integers. Never reuse a number.
3. **Avoid destructive changes.** Don't drop or rename a column the running code still reads. Use expand → migrate → contract:
   - Release 1: add the new column, nullable or with a default.
   - Release 2: backfill it, then switch the code to the new column.
   - Release 3: drop the old column.
4. **Large tables:**
   - Use `CREATE INDEX CONCURRENTLY` in its own migration with `-- flyway:executeInTransaction=false` on the first line.
   - Add a `NOT NULL` or `CHECK` constraint as `NOT VALID` first, then `VALIDATE CONSTRAINT` in a later migration.
5. **Adding a status value** (statuses are varchar plus CHECK):
   ```sql
   ALTER TABLE orders DROP CONSTRAINT ck_orders_status;
   ALTER TABLE orders ADD CONSTRAINT ck_orders_status CHECK (status IN (..., 'NEW_VALUE'));
   ```
   Add the Java enum constant in the same release. If the status should block a table or the hall, update the `EXCLUDE` constraint's `WHERE` clause **and** `TableBookingStatus.BLOCKING` / `PartyHallBookingStatus.BLOCKING` together.
6. **Reference data** (new roles or permissions) goes in a new seed migration that uses `INSERT ... ON CONFLICT DO NOTHING`.
7. **Business data** (menu, prices, hours, tables) is never put in migrations. The owner enters it through the admin.
8. **Every migration must run on an empty database.** `MigrationTest` checks this on every test run.

## Commands

```bash
# Apply migrations: happens automatically when the API starts
cd apps/api && ./mvnw spring-boot:run -Dspring-boot.run.profiles=local

# Inspect the state
docker compose exec postgres psql -U caffino -d caffino_grand \
  -c "select version, description, success, installed_on from flyway_schema_history order by installed_rank"

# Run all database tests (fresh PostgreSQL 17 container, all migrations applied)
cd apps/api && ./mvnw test

# Reset the LOCAL development database (destroys local data only)
docker compose down
docker volume rm caffino-grand_postgres-data
docker compose up -d --wait
```

There is no Flyway `clean` in application config, and it must never be enabled in production.

## Production

- Take a database backup before every deployment that contains migrations.
- Migrations run on API startup. Run a single API instance while migrating; Flyway's lock table also protects against concurrent runs.
- Rollbacks are done forward: write a new migration that reverses the change. Never edit or delete history.
