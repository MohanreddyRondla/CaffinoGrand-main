// Temporary "E2E Test" menu rows for browser tests. Clearly labelled, inserted for a run and
// deleted afterwards; they are never real menu data.
import { execFileSync } from "node:child_process";

const PG = process.env.PG_CONTAINER ?? "caffino-grand-postgres-1";
const REDIS = process.env.REDIS_CONTAINER ?? "caffino-grand-redis-1";

/*
 * Browser tests write temporary data (dishes, staff, tables, hours, orders…). They must never run
 * against the restaurant's business database. E2E_DB names an isolated test database, and the API
 * under test must use the same one (POSTGRES_DB=<E2E_DB>). Without it, or pointed at the business
 * database, every fixture refuses to run. (Phase 9.5 Step 5.)
 */
const BUSINESS_DB = "caffino_grand";
const E2E_DB = process.env.E2E_DB;
function testDatabase() {
  if (!E2E_DB || E2E_DB === BUSINESS_DB) {
    throw new Error(
      `Refusing to touch the database: set E2E_DB to an isolated test database (for example caffino_grand_e2e) and start the API with POSTGRES_DB set to the same name. ` +
      `The browser tests never write to the business database "${BUSINESS_DB}".`,
    );
  }
  return E2E_DB;
}

export const psql = (sql) => execFileSync("docker", ["exec", PG, "psql", "-U", "caffino", "-d", testDatabase(), "-v", "ON_ERROR_STOP=1", "-tAc", sql], { encoding: "utf8" });
export const redis = (...args) => execFileSync("docker", ["exec", REDIS, "sh", "-c", `redis-cli -a "$REDIS_PASSWORD" --no-auth-warning ${args.join(" ")}`], { encoding: "utf8" });

const SEED_SQL = `
BEGIN;
INSERT INTO food_categories (name, slug, sort_order) VALUES ('E2E Test Dishes', 'e2e-test-dishes', 999);
INSERT INTO menu_items (category_id, name, slug, description, diet_type, base_price, featured, available)
SELECT id, 'E2E Test Thali', 'e2e-test-thali', 'Temporary test dish', 'VEG', 200.00, true, true FROM food_categories WHERE slug = 'e2e-test-dishes';
INSERT INTO menu_items (category_id, name, slug, diet_type, base_price, available)
SELECT id, 'E2E Test Chicken', 'e2e-test-chicken', 'NON_VEG', 250.00, false FROM food_categories WHERE slug = 'e2e-test-dishes';
INSERT INTO menu_customizations (menu_item_id, kind, name, price_amount, is_default, sort_order)
SELECT id, 'PORTION', 'Regular', 200.00, true, 1 FROM menu_items WHERE slug = 'e2e-test-thali';
INSERT INTO menu_customizations (menu_item_id, kind, name, price_amount, is_default, sort_order)
SELECT id, 'PORTION', 'Large', 320.00, false, 2 FROM menu_items WHERE slug = 'e2e-test-thali';
INSERT INTO menu_customizations (menu_item_id, kind, name, price_amount)
SELECT id, 'ADD_ON', 'Extra Test Sauce', 25.50 FROM menu_items WHERE slug = 'e2e-test-thali';
INSERT INTO menu_items (category_id, name, slug, description, diet_type, base_price, available, sort_order)
SELECT id, 'E2E Test Lassi', 'e2e-test-lassi', 'Temporary test drink', 'VEG', 80.00, true, 3 FROM food_categories WHERE slug = 'e2e-test-dishes';
COMMIT;`;
// Orders that contain E2E test dishes (and their payments) go first: payments keep orders, and a
// counter payment must keep its collecting staff member.
// Never touches an order paid through the real Razorpay Test Mode (its Razorpay order id is not a fake "E2E" one):
// those payments, refunds, webhooks and audit records are kept as verification evidence.
const E2E_ORDERS = `(SELECT oi.order_id FROM order_items oi JOIN menu_items m ON m.id = oi.menu_item_id WHERE m.slug LIKE 'e2e-test-%'
  AND oi.order_id NOT IN (SELECT order_id FROM payments WHERE order_id IS NOT NULL AND razorpay_order_id IS NOT NULL AND razorpay_order_id NOT LIKE '%E2E%'))`;
const ORDER_CLEANUP_SQL = `
DELETE FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${E2E_ORDERS});
DELETE FROM payment_webhook_events WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${E2E_ORDERS}) OR payload::text LIKE '%\\_E2E%';
DELETE FROM payment_transactions WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${E2E_ORDERS});
DELETE FROM payments WHERE order_id IN ${E2E_ORDERS};
DELETE FROM orders WHERE id IN ${E2E_ORDERS};`;
const CLEANUP_SQL = ORDER_CLEANUP_SQL + `
DELETE FROM menu_items WHERE slug LIKE 'e2e-test-%';
DELETE FROM food_categories WHERE slug = 'e2e-test-dishes';`;

export function seedMenu() {
  psql(CLEANUP_SQL);
  psql(SEED_SQL);
}
export function cleanupMenu() {
  psql(CLEANUP_SQL);
}

// ---------------------------------------------------------------- ordering (Phase 6)

/** Temporary staff accounts for the ordering journey (password below; deleted afterwards). */
export const E2E_STAFF_PASSWORD = "E2E-Kitchen-Board-2026";
const E2E_STAFF_HASH = "{bcrypt}$2a$10$7iqoME9snXMful4ElTK49eZjb3Zd345t1kWnCWV0ZArnR8wnJIy8.";
export const E2E_MANAGER = "e2e-manager@caffino.test";
export const E2E_KITCHEN = "e2e-kitchen@caffino.test";

const STAFF_CLEANUP_SQL = `
DELETE FROM staff WHERE user_id IN (SELECT id FROM users WHERE email::text LIKE 'e2e-%@caffino.test');
DELETE FROM users WHERE email::text LIKE 'e2e-%@caffino.test';`;

function staffSql(email, name, role) {
  return `
WITH u AS (INSERT INTO users (user_type, status, email, email_verified_at, password_hash, password_changed_at)
           VALUES ('STAFF', 'ACTIVE', '${email}', now(), '${E2E_STAFF_HASH}', now()) RETURNING id)
INSERT INTO staff (user_id, display_name) SELECT id, '${name}' FROM u;
INSERT INTO user_roles (user_id, role_id) SELECT u.id, r.id FROM users u, roles r WHERE u.email = '${email}' AND r.code = '${role}';`;
}

export function seedStaff() {
  psql(ORDER_CLEANUP_SQL);
  psql(STAFF_CLEANUP_SQL);
  psql("BEGIN;" + staffSql(E2E_MANAGER, "E2E Manager", "MANAGER") + staffSql(E2E_KITCHEN, "E2E Kitchen", "KITCHEN_STAFF") + "COMMIT;");
}
export function cleanupStaff() {
  psql(ORDER_CLEANUP_SQL); // their orders and counter payments first
  psql(STAFF_CLEANUP_SQL);
}

// ---------------------------------------------------------------- admin completion (Phase 10)
/** Temporary Owner for the Phase 10 journey (menu, customers, settings, reports). Same password and clean-up as the other E2E staff. */
export const E2E_OWNER = "e2e-owner@caffino.test";
export function seedOwner() {
  psql(`DELETE FROM staff WHERE user_id IN (SELECT id FROM users WHERE email = '${E2E_OWNER}'); DELETE FROM users WHERE email = '${E2E_OWNER}';`);
  psql("BEGIN;" + staffSql(E2E_OWNER, "E2E Owner", "OWNER") + "COMMIT;");
}
/**
 * Clears the sign-in rate-limit counters (hashed keys, no personal or business data), so running a suite several
 * times in a row is not stopped by "10 staff sign-ins per account in 15 minutes". Only the counters are removed;
 * sessions and everything else in Redis are left alone.
 */
export function resetLoginRateLimits() {
  testDatabase(); // the same guard as every other fixture: never during a run against the business database
  for (const bucket of ["staff-login-ip", "staff-login-account", "otp-request-ip", "otp-verify-ip"]) {
    const keys = redis("--scan", "--pattern", `'caffino:rl:${bucket}:*'`).split(/\s+/).filter(Boolean);
    for (const key of keys) redis("DEL", `'${key}'`);
  }
}
/**
 * Removes what the Phase 10 journey creates through the admin screens: the "E2E Phase10" category and
 * dishes (and the test orders and counter payments that contain them), and the staff notifications of
 * the temporary staff. Rows are found by their clearly labelled names only.
 */
export function phase10Cleanup() {
  const orders = `(SELECT oi.order_id FROM order_items oi JOIN menu_items m ON m.id = oi.menu_item_id WHERE m.slug LIKE 'e2e-phase10-%')`;
  psql(`
DELETE FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${orders});
DELETE FROM payment_transactions WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${orders});
DELETE FROM payments WHERE order_id IN ${orders};
DELETE FROM orders WHERE id IN ${orders};
DELETE FROM menu_items WHERE slug LIKE 'e2e-phase10-%';
DELETE FROM food_categories WHERE slug LIKE 'e2e-phase10-%';
DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email::text LIKE 'e2e-%@caffino.test');`);
}

/** Turns online ordering on for the run and returns the previous value so it can be restored. */
export function openOrdering() {
  const before = psql("SELECT accepting_orders FROM restaurant_settings").trim() === "t";
  psql("UPDATE restaurant_settings SET accepting_orders = true");
  return before;
}
export function restoreOrdering(before) {
  psql(`UPDATE restaurant_settings SET accepting_orders = ${before ? "true" : "false"}`);
}

// ------------------------------------------------------------------ table booking (Phase 7)
// A clearly labelled temporary booking setup: three "E2E-" tables, TABLE_BOOKING hours and booking
// rules, used only for the run. The run refuses to start if real tables or booking hours exist, and
// the previous booking settings are restored exactly afterwards.
const BOOKING_SETTING_COLUMNS = [
  "table_booking_enabled", "table_booking_duration_minutes", "table_turnover_buffer_minutes", "booking_grace_period_minutes",
  "booking_advance_days", "max_guests_per_booking", "approval_required_above_guests", "table_cancellation_cutoff_minutes",
];
const E2E_BOOKINGS = `(SELECT booking_id FROM table_booking_tables WHERE table_id IN (SELECT id FROM restaurant_tables WHERE code LIKE 'E2E-%'))`;

export function bookingCleanup(phones = []) {
  const byPhone = phones.length ? ` OR guest_phone_e164 IN (${phones.map((p) => `'${p}'`).join(",")})` : "";
  psql(`DELETE FROM table_bookings WHERE id IN ${E2E_BOOKINGS}${byPhone};`);
  psql("DELETE FROM restaurant_tables WHERE code LIKE 'E2E-%';");
}

/** Seeds the temporary setup and returns the previous settings so they can be restored. */
export function seedBookingSetup({ maxGuests = 8, approvalAbove = 6 } = {}) {
  const realTables = Number(psql("SELECT count(*) FROM restaurant_tables WHERE code NOT LIKE 'E2E-%'").trim());
  const realHours = Number(psql("SELECT count(*) FROM business_hours WHERE service = 'TABLE_BOOKING'").trim());
  if (realTables || realHours) {
    throw new Error("Real tables or table booking hours exist; the booking e2e only runs against an unconfigured booking setup.");
  }
  const before = psql(`SELECT ${BOOKING_SETTING_COLUMNS.map((c) => `coalesce(${c}::text, 'NULL')`).join(" || '|' || ")} FROM restaurant_settings`).trim().split("|");
  bookingCleanup();
  psql(`UPDATE restaurant_settings SET table_booking_enabled = true, table_booking_duration_minutes = 60, table_turnover_buffer_minutes = 0,
        booking_advance_days = 7, max_guests_per_booking = ${maxGuests}, approval_required_above_guests = ${approvalAbove},
        booking_grace_period_minutes = NULL, table_cancellation_cutoff_minutes = NULL`);
  psql(`INSERT INTO business_hours (service, day_of_week, opens_at, closes_at) SELECT 'TABLE_BOOKING', d, '10:00', '22:00' FROM generate_series(1, 7) d`);
  psql(`INSERT INTO restaurant_tables (code, seating_area, min_capacity, max_capacity, combinable, sort_order) VALUES
        ('E2E-T1', 'Indoor', 2, 4, true, 1), ('E2E-T2', 'Indoor', 2, 4, true, 2), ('E2E-P1', 'Patio', 1, 2, false, 3)`);
  return before;
}

export function restoreBookingSetup(before, phones = []) {
  bookingCleanup(phones);
  // Only undo what seedBookingSetup created. Without `before` the seed refused (real tables or booking
  // hours exist), so the booking hours belong to the restaurant and must not be touched.
  if (!before) return;
  // seedBookingSetup only runs when no real booking hours exist, so every TABLE_BOOKING row is the test's.
  psql("DELETE FROM business_hours WHERE service = 'TABLE_BOOKING'");
  const sets = BOOKING_SETTING_COLUMNS.map((c, i) => `${c} = ${before[i] === "NULL" ? "NULL" : c === "table_booking_enabled" ? before[i] : Number(before[i])}`);
  psql(`UPDATE restaurant_settings SET ${sets.join(", ")}`);
}

// ------------------------------------------------------------------ party hall (Phase 8)
// A clearly labelled temporary hall setup for the run (capacity, two daily slots, rules and an
// "E2E Silver" package). The run refuses to start if real hall configuration exists, and restores
// the previous values exactly afterwards.
const HALL_SETTING_COLUMNS = ["hall_advance_type", "hall_advance_value", "hall_min_notice_days", "hall_hold_hours", "hall_cancellation_policy"];
const HALL_COLUMNS = ["description", "min_guests", "max_guests", "base_price", "price_per_person"];
const sqlValue = (v) => (v === "NULL" ? "NULL" : `'${v.replaceAll("'", "''")}'`);

export function hallCleanup(phones = []) {
  const byPhone = phones.length ? ` OR contact_phone_e164 IN (${phones.map((p) => `'${p}'`).join(",")})` : "";
  const ids = `(SELECT id FROM party_hall_bookings WHERE package_id IN (SELECT id FROM party_hall_packages WHERE name LIKE 'E2E %')${byPhone})`;
  // Test rows only: cancel first, so removing their payments does not break the paid-in-full rule (ck_phb_confirm_paid).
  psql(`UPDATE party_hall_bookings SET status = 'CANCELLED', cancelled_at = now() WHERE id IN ${ids} AND status IN ('CONFIRMED', 'COMPLETED');
        DELETE FROM booking_payments WHERE party_hall_booking_id IN ${ids};
        DELETE FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE party_hall_booking_id IN ${ids});
        DELETE FROM payment_webhook_events WHERE payment_id IN (SELECT id FROM payments WHERE party_hall_booking_id IN ${ids});
        DELETE FROM payment_transactions WHERE payment_id IN (SELECT id FROM payments WHERE party_hall_booking_id IN ${ids});
        DELETE FROM payments WHERE party_hall_booking_id IN ${ids};
        DELETE FROM party_hall_bookings WHERE id IN ${ids};`);
  psql("DELETE FROM party_hall_packages WHERE name LIKE 'E2E %';");
}

export function seedHallSetup() {
  const real = psql(`SELECT (SELECT count(*) FROM business_hours WHERE service = 'PARTY_HALL') + (SELECT count(*) FROM party_hall_packages WHERE name NOT LIKE 'E2E %')
                     + (SELECT count(*) FROM party_halls WHERE max_guests IS NOT NULL)`).trim();
  if (real !== "0") throw new Error("Real party hall configuration exists; the hall e2e only runs against an unconfigured hall.");
  const read = (table, cols) => psql(`SELECT ${cols.map((c) => `coalesce(${c}::text, 'NULL')`).join(" || '\u001f' || ")} FROM ${table} LIMIT 1`).replace(/\n$/, "").split("\u001f");
  const before = { settings: read("restaurant_settings", HALL_SETTING_COLUMNS), hall: read("party_halls", HALL_COLUMNS) };
  hallCleanup();
  psql("UPDATE party_halls SET min_guests = 20, max_guests = 100");
  psql(`INSERT INTO business_hours (service, day_of_week, opens_at, closes_at)
        SELECT 'PARTY_HALL', d, t.o, t.c FROM generate_series(1, 7) d, (VALUES ('12:00'::time, '16:00'::time), ('19:00'::time, '23:00'::time)) t(o, c)`);
  psql("UPDATE restaurant_settings SET hall_hold_hours = 48, hall_advance_type = 'PERCENT', hall_advance_value = 25");
  psql(`INSERT INTO party_hall_packages (party_hall_id, name, inclusions, price_per_person, min_guests, sort_order)
        SELECT id, 'E2E Silver', 'Welcome drink' || chr(10) || 'Buffet dinner', 500.00, 30, 1 FROM party_halls`);
  return before;
}

export function restoreHallSetup(before, phones = []) {
  hallCleanup(phones);
  psql("DELETE FROM business_hours WHERE service = 'PARTY_HALL'");
  if (!before) return;
  psql(`UPDATE restaurant_settings SET ${HALL_SETTING_COLUMNS.map((c, i) => `${c} = ${sqlValue(before.settings[i])}`).join(", ")}`);
  psql(`UPDATE party_halls SET ${HALL_COLUMNS.map((c, i) => `${c} = ${sqlValue(before.hall[i])}`).join(", ")}`);
}
