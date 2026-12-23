# Database schema

PostgreSQL 17, schema `public`, Flyway version **v16**. The SQL in `apps/api/src/main/resources/db/migration/` is the source of truth; this page summarises it.

## Conventions

| Topic | Rule |
|---|---|
| Primary keys | `uuid DEFAULT gen_random_uuid()`. JPA generates UUIDs too. |
| Human numbers | `order_number`, `booking_number` and `enquiry_number` come from sequences, separate from the PK. |
| Time | `timestamptz` (stored in UTC, shown in IST). `date` and `time` only for calendar values (event date, opening hours). |
| Money | `numeric(12,2)` with an explicit `currency varchar(3) DEFAULT 'INR'`. Java uses `BigDecimal`; no float/double anywhere. Percentages are `numeric(5,2)`. |
| Enums | `varchar` plus a `CHECK (col IN (...))`. Java uses `@Enumerated(STRING)`. |
| Mutable rows | `created_at`, `updated_at` (also maintained by trigger `set_updated_at`) and `version bigint` (optimistic locking). |
| Append-only rows | `created_at` only. |
| Phone numbers | E.164, checked with `^\+[1-9][0-9]{7,14}$`. |
| Case-insensitive text | `citext` for emails and coupon codes. |
| Unknown business values | Nullable. NULL means "not supplied by the owner yet". |

## Counts (verified on the development database)

| Object | Count |
|---|---|
| Tables (excluding `flyway_schema_history`) | 39 |
| Primary keys | 40 (including Flyway's table) |
| Foreign keys | 54 |
| Unique constraints | 29, plus 13 partial unique indexes |
| CHECK constraints | 153 |
| EXCLUDE constraints | 2 |
| Indexes (all) | 135 |
| Triggers | 34 (31 `updated_at` triggers, plus refund-total, order-paid, hall advance sync and audit append-only) |

## Tables

Column lists show the important columns; see the migration for the full definition. ✱ = NOT NULL.

### Identity and access (V2)
| Table | Key columns | Constraints and indexes |
|---|---|---|
| **users** | user_type✱, status✱, phone_e164, phone_verified_at, email (citext), password_hash, failed_login_count✱, locked_until, last_login_at, deleted_at | `ux_users_phone`, `ux_users_email` (partial unique); a customer needs a phone; staff need an email; `ck_users_password_hash` requires an encoder prefix (`{bcrypt}…`), which blocks plaintext |
| **roles** | code✱ (unique), name✱, system_role✱ | code pattern `^[A-Z][A-Z0-9_]*$` |
| **permissions** | code✱ (unique), module✱ | code pattern `module.action` |
| **user_roles** | user_id✱, role_id✱, assigned_by_user_id | unique (user_id, role_id) |
| **role_permissions** | role_id✱, permission_id✱ | unique (role_id, permission_id) |
| **customers** | user_id✱ (unique), full_name, email, vehicle_number, vehicle_description, terms_accepted_at | index on lower(full_name) |
| **customer_addresses** | customer_id✱, line1✱, city✱, state✱, postal_code✱, latitude, longitude, is_default✱ | one default address per customer; 6-digit PIN code |
| **customer_notification_preferences** | customer_id✱, channel✱, category✱, enabled✱, consent_updated_at✱ | unique (customer, channel, category) |
| **staff** | user_id✱ (unique), display_name✱, job_title, employee_code (unique), active✱ | |
| **verification_codes** | phone_e164✱, purpose✱, channel✱, code_hash✱, expires_at✱, attempt_count✱, max_attempts✱, consumed_at, invalidated_at, request_ip | `ck_vc_hash` (64 hex characters: no plaintext); `ck_vc_attempts` (count ≤ max); `ux_vc_one_active` (one live code per phone and purpose); index (phone, created_at) for rate limiting |

### Restaurant configuration (V3)
| Table | Key columns | Constraints and indexes |
|---|---|---|
| **restaurant_settings** | Details: name✱, legal_name, gstin, address, city, state, postal_code, lat/long, phone, whatsapp, email, timezone✱, currency✱. Ordering: accepting_orders✱, self_pickup / drive_in / delivery / online_payment / pay_at_pickup / cod enabled flags✱, default_prep_time_minutes, pickup_slot_interval_minutes, max_schedule_days_ahead, min_order_amount. Tax: tax_rate_percent, prices_include_tax, packaging_charge_type, packaging_charge_value. Table booking: duration, turnover buffer, grace period, advance days, max guests, approval threshold, cancellation cutoff, policy. Hall: advance type/value, minimum notice days, cancellation policy. Texts: refund, terms, privacy | singleton (exactly one row); range checks on every number; GSTIN format |
| **business_hours** | service✱, day_of_week✱ (1–7), opens_at✱, closes_at✱, closes_next_day✱ | unique (service, day, opens_at); closes after opens unless past midnight |
| **restaurant_tables** | code✱ (unique), seating_area, min_capacity✱, max_capacity✱, combinable✱, active✱, sort_order✱ | max ≥ min > 0 |
| **party_halls** | name✱ (unique), description, min_guests, max_guests, base_price, price_per_person, currency✱, active✱ | |
| **party_hall_packages** | party_hall_id✱, name✱, inclusions, price_per_person, min_guests, active✱ | unique (hall, name) |

### Menu (V4)
| Table | Key columns | Constraints and indexes |
|---|---|---|
| **food_categories** | name✱, slug✱ (unique), sort_order✱, active✱ | unique lower(name); slug pattern |
| **menu_items** | category_id✱, name✱, slug✱ (unique), description, image_url, diet_type✱, base_price✱, currency✱, prep_time_minutes, available✱, featured✱, archived_at | price ≥ 0; listing indexes exclude archived items |
| **menu_customizations** | menu_item_id✱, kind✱ (PORTION/ADD_ON), name✱, price_amount✱, is_default✱, available✱, archived_at | unique name per item and kind; one default portion; only portions can be the default |
| **menu_item_availability** | menu_item_id✱, day_of_week, start_time✱, end_time✱, valid_from, valid_until | end > start |

### Orders and coupons (V5)
| Table | Key columns | Constraints and indexes |
|---|---|---|
| **coupons** | code✱ (citext, unique), discount_type✱, discount_value✱, max_discount_amount, min_order_amount, valid_from/until, usage limits, active✱ | percent ≤ 100; window order |
| **orders** | order_number✱ (unique), customer_id, customer_name✱, customer_phone_e164✱, fulfilment_type✱, status✱, payment_method✱, payment_status✱, subtotal / tax / packaging / discount / total amounts✱, tax_rate_percent, coupon_id + coupon_code, kitchen_note, scheduled_for, estimated_ready_at, lifecycle timestamps, idempotency_key✱ (unique) | `ck_orders_total` (total = subtotal + tax + packaging − discount); amounts ≥ 0; coupon id and code set together; cancelled/rejected need cancelled_at; partial index on active statuses for the live board; `trg_orders_paid_requires_payment` (deferred) |
| **order_items** | order_id✱, menu_item_id, item_name✱, diet_type✱, unit_price✱, quantity✱, line_total✱, currency✱, note | `ck_oi_line_total` (= unit × quantity); quantity 1–99 |
| **order_item_customizations** | order_item_id✱, menu_customization_id, kind✱, name✱, price_amount✱ | at most one PORTION per line |
| **order_status_history** | order_id✱, from_status, to_status✱, actor_type✱, changed_by_user_id, note | index (order, created_at) |
| **pickup_details** | order_id✱ (unique), method✱, vehicle_number, vehicle_description, pickup slot, customer_arrived_at, handed_over_at, handed_over_by_user_id | `ck_pd_drive_in_vehicle` (drive-in needs a vehicle number) |
| **coupon_redemptions** | coupon_id✱, order_id✱ (unique), customer_id, discount_amount✱, status✱, reversed_at | partial indexes for limit counting |

### Reservations (V6)
| Table | Key columns | Constraints and indexes |
|---|---|---|
| **table_bookings** | booking_number✱, customer_id, guest_name✱, guest_phone_e164✱, party_size✱, starts_at✱, ends_at✱, status✱, source✱, requires_approval✱, seating_preference, occasion, special_request, approval / decline / seat / complete / cancel fields | ends > starts; unique (id, status, starts_at, ends_at) as the FK target; `ux_tb_no_duplicate_active` (same phone and start while active) |
| **table_booking_tables** | booking_id✱, table_id✱, booking_status✱, starts_at✱, ends_at✱ | `fk_tbt_booking_sync` composite FK ON UPDATE CASCADE; unique (booking, table); **`ex_tbt_no_overlap`** |
| **table_booking_history** | booking_id✱, from_status, to_status✱, actor_type✱, changed_by_user_id, note | |
| **party_hall_bookings** | enquiry_number✱, party_hall_id✱, package_id, customer_id, contact fields✱, event_type✱, event_date✱, slot_label, starts_at, ends_at, guest_count✱, budget_per_person, requirements, internal_note, status✱, source✱, quoted_amount, advance_required_amount, advance_paid_amount✱ (trigger), lifecycle fields | blocking statuses need a window; **`ex_phb_no_overlap`** |
| **party_hall_booking_history** | booking_id✱, from_status, to_status✱, actor_type✱, changed_by_user_id, note | |

### Payments (V7)
| Table | Key columns | Constraints and indexes |
|---|---|---|
| **payments** | purpose✱, order_id or party_hall_booking_id (exactly one), method✱, status✱, amount✱, amount_refunded✱, currency✱, razorpay_order_id (unique), idempotency_key✱ (unique), collected_by_user_id, collected_at, captured_at, failure_reason | `ux_payments_one_success_per_order`; a Razorpay payment needs its order id; counter collections need who and when; captured needs captured_at; refunded ≤ amount |
| **payment_transactions** | payment_id✱, type✱, status✱, amount✱, razorpay_payment_id, provider_method, error fields, signature_verified✱, source✱, raw_payload (jsonb), occurred_at✱ | unique (razorpay_payment_id, type); `ck_pt_callback_verified` |
| **refunds** | payment_id✱, amount✱, status✱, reason✱, razorpay_refund_id (unique), idempotency_key✱ (unique), initiated_by_user_id, processed_at | `trg_refunds_total`: PENDING + PROCESSED total ≤ payment amount (locks the payment row) |
| **payment_webhook_events** | provider✱, event_id✱, event_type✱, signature_valid✱, payload✱ (jsonb), payload_sha256✱, status✱, processing_attempts✱, last_error, payment_id, received_at✱, processed_at | unique (provider, event_id); invalid signature can never be PROCESSED |
| **booking_payments** | party_hall_booking_id✱, payment_id (unique), kind✱, method✱, status✱, amount✱, reference, received_at, recorded_by_user_id, note, void fields | manual RECEIVED needs recorder and time; RAZORPAY ⇔ payment_id; unique (method, reference) unless voided |

#### Online payments additions (V13, Phase 9)
| Table | Added | Constraints and indexes |
|---|---|---|
| **payments** | purpose `PARTY_HALL_BALANCE` | `ux_payments_one_online_per_order` (one Razorpay order per food order; retries reuse it); `ux_payments_one_open_per_hall_booking` (one CREATED/FAILED hall attempt); `ck_pay_hall_online` (hall purposes are Razorpay only); `ck_pay_refund_state` (REFUNDED ⇔ refunded = amount, PARTIALLY_REFUNDED ⇔ 0 < refunded < amount, otherwise 0) |
| **refunds** | source✱ (STAFF, ORDER_REJECTED, LATE_PAYMENT, PROVIDER), submit_attempts✱, last_attempt_at, provider_error (jsonb, V15) | `ck_refunds_provider_error` (FAILED only); `ck_refunds_processed` (processed_at); `ix_refunds_status` |
| **booking_payments** | refunded_amount✱ | `ck_bp_refunded` (0 ≤ refunded ≤ amount); `ck_bp_refund_online` (only Razorpay payments are refunded). `sync_hall_advance_paid` now sums amount − refunded_amount |
| **payment_reconciliation_reports** | trigger_type✱ (SCHEDULED, MANUAL), run_by_user_id, period, captured / refunded / failed / checked / corrected counts and amounts, issues✱ (jsonb), provider_reachable✱ | append-only (the staff member of a manual run is recorded by the application; V14 dropped the database check so staff accounts can still be removed) |

### Notifications, reviews and audit (V8)
| Table | Key columns | Constraints and indexes |
|---|---|---|
| **notifications** | user_id, channel✱, recipient✱, template_code✱, category✱, payload✱ (jsonb), status✱, provider_message_id, related entity, attempts✱, last_error, scheduled_at✱, sent/delivered/read timestamps | unique (channel, provider_message_id); partial outbox index |
| **reviews** | customer_id✱, order_id, rating✱ (1–5), comment, status✱, moderation fields, published_at | one review per order |
| **audit_logs** | actor_type✱, actor_user_id, action✱, entity_type✱, entity_id, before_state, after_state (jsonb), ip_address, user_agent, request_id | append-only trigger; indexes by entity, actor and time |

#### Staff notifications and report indexes (V16, Phase 10)
| Table | Added | Constraints and indexes |
|---|---|---|
| **notifications** | dedupe_key (nullable) | `ux_notif_dedupe` partial unique (user_id, dedupe_key): one in-app staff notification per person and event, enforced by the database; `ix_notif_inbox_unread` (user_id, created_at DESC) for unread in-app rows. In-app rows use channel `IN_APP`, category `STAFF_ALERT`, payload `{ topic, title, body, link }`, `read_at` |
| **staff_notification_preferences** (new) | user_id✱, topic✱, enabled✱ | unique (user_id, topic); topic IN (ORDERS, PAYMENTS, TABLE_BOOKINGS, PARTY_HALL, SYSTEM); deleted with the user. No rows are seeded: every topic is on until a staff member switches it off |
| **orders**, **payments**, **refunds** | – | `ix_orders_placed` (placed_at), `ix_payments_captured` (captured_at), `ix_refunds_processed` (processed_at, PROCESSED only): the columns the reports and the overview filter on |

V16 changes no existing row, column or constraint. The schema now has 41 tables (40 before V16: the 39 counted in
the table above plus `payment_reconciliation_reports` from V13), verified on a fresh database built from V1–V16.

## Seed data

| Migration | Rows |
|---|---|
| V9 | 4 roles, 33 permissions, 62 role-permission links (OWNER 29, MANAGER 25, KITCHEN_STAFF 4, CUSTOMER 4) |
| V10 | 1 `restaurant_settings` row (name, Karimnagar, Telangana, IN, INR, Asia/Kolkata, launch toggles; everything else NULL; `accepting_orders = false`) and 1 `party_halls` row named "Party Hall" (no capacity or pricing) |
| V11 | Ordering (Phase 6, additive): `orders.checkout_fingerprint` (idempotency fingerprint), `pickup_details.vehicle_type` (CAR / TWO_WHEELER / OTHER), `pickup_details.handover_failed_attempts`, check that a handover by staff has a time, index for completed orders |
| V16 | Phase 10 (additive): no data. Structure only, described above |
| V12 | Party hall enquiries (Phase 8, additive): `restaurant_settings.hall_hold_hours` (date-hold length, NULL = holds unavailable), `party_hall_bookings.quotation_note`, `hold_expires_at`, `held_by_user_id`; checks `ck_phb_advance_within_quote` (advance ≤ quoted total) and `ck_phb_confirm_paid` (CONFIRMED / COMPLETED only when received payments cover the required advance); partial index on hold expiry |

No users, passwords, menu items, prices, customers, tables, hours, coupons or transactions are seeded.
