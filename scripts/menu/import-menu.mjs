// Loads the official Caffino Grand menu (official-menu.mjs) into a database, replacing whatever menu was there.
//
//   node scripts/menu/import-menu.mjs --db=caffino_grand --dry-run    show what would change, change nothing
//   node scripts/menu/import-menu.mjs --db=caffino_grand              import
//   node scripts/menu/import-menu.mjs --db=... --replace              import again from the PDF, DISCARDING admin edits
//
// Safety
//   - A backup (pg_dump) is written to backups/ and checked before anything changes.
//   - Everything happens in one transaction: it all succeeds or nothing changes.
//   - Only the menu tables are written (plus one audit log entry). Orders, customers, bookings, payments and
//     coupons are fingerprinted before and after inside the transaction, and any difference cancels the import.
//   - A dish that a past order or a coupon refers to is never deleted: if it is on the official menu it is updated
//     in place, otherwise it is archived, as the admin does.
//
// Running it again
//   The first import replaces the old menu. After that the admin owns the menu, so a normal re-run only adds
//   official dishes that are missing and attaches photos to dishes that have none. It never overwrites an edit,
//   brings back a dish the restaurant removed, or deletes a dish the restaurant added.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRows, SOURCE } from "./official-menu.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PUBLIC = join(ROOT, "apps", "web", "public");
const CONTAINER = process.env.PG_CONTAINER || "caffino-grand-postgres-1";
const MARK = "menu.official_imported";
const DB = process.argv.find((a) => a.startsWith("--db="))?.slice(5);
const DRY = process.argv.includes("--dry-run");
const REPLACE = process.argv.includes("--replace");

if (!DB || !/^[a-z0-9_]+$/.test(DB)) {
  console.error("Say which database: --db=caffino_grand (the restaurant) or --db=caffino_grand_demo (the demo).");
  process.exit(1);
}

const run = (cmd, input, encoding = "utf8") => execFileSync("docker", ["exec", "-i", CONTAINER, "sh", "-c", cmd], { input, encoding, maxBuffer: 1024 * 1024 * 1024 });
const psql = (sql) => run(`psql -U "$POSTGRES_USER" -d ${DB} -qAt -v ON_ERROR_STOP=1`, sql).trim();
const q = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const list = (xs) => xs.map(q).join(", ");
const image = (kind, slug) => (existsSync(join(PUBLIC, "menu", kind, `${slug}.webp`)) ? `/menu/${kind}/${slug}.webp` : null);

if (psql("SELECT count(*) FROM information_schema.columns WHERE table_name = 'menu_items' AND column_name = 'bestseller'") !== "1") {
  console.error(`Database "${DB}" has no up-to-date tables. Start the API on it once (it creates them), then run this again.`);
  process.exit(1);
}

const { categories, items, options } = buildRows();
const first = psql(`SELECT count(*) FROM audit_logs WHERE action = '${MARK}'`) === "0";
const replace = first || REPLACE;
const slugs = items.map((i) => i.slug);
const catSlugs = categories.map((c) => c.slug);

// Tables that must be exactly the same afterwards.
const PROTECTED = ["users", "customers", "customer_addresses", "orders", "order_items", "order_item_customizations", "order_status_history",
  "pickup_details", "payments", "payment_transactions", "refunds", "booking_payments", "coupons", "coupon_targets", "coupon_redemptions", "reviews",
  "table_bookings", "table_booking_history", "party_hall_bookings", "party_hall_booking_history", "restaurant_settings", "staff"];
const fingerprint = `SELECT md5(string_agg(part, '|')) FROM (${PROTECTED.map((t) => `SELECT '${t}' || count(*) || coalesce(md5(string_agg(r::text, '' ORDER BY r::text)), '') AS part FROM ${t} r`).join(" UNION ALL ")}) parts`;

const USED_ITEM = "(EXISTS (SELECT 1 FROM order_items o WHERE o.menu_item_id = m.id) OR EXISTS (SELECT 1 FROM coupon_targets t WHERE t.menu_item_id = m.id))";
const sql = [];
sql.push("BEGIN;", "LOCK TABLE food_categories, menu_items, menu_customizations IN SHARE ROW EXCLUSIVE MODE;");
sql.push(`CREATE TEMP TABLE before_import ON COMMIT DROP AS SELECT (${fingerprint}) AS fp, (SELECT count(*) FROM food_categories) AS cats, (SELECT count(*) FROM menu_items WHERE archived_at IS NULL) AS dishes;`);

const insertCategory = (c, tail) => `INSERT INTO food_categories (name, slug, description, image_url, sort_order, active)
  SELECT ${q(c.name)}, ${q(c.slug)}, ${q(c.description)}, ${q(image("categories", c.slug))}, ${c.sort}, true ${tail};`;
const insertItem = (i, tail) => `INSERT INTO menu_items (category_id, name, slug, description, image_url, diet_type, base_price, available, featured, sort_order)
  SELECT c.id, ${q(i.name)}, ${q(i.slug)}, ${q(i.description)}, ${q(image("items", i.slug))}, ${q(i.dietType)}, ${i.price}, true, ${i.featured}, ${i.sort} FROM food_categories c WHERE c.slug = ${q(i.category)} ${tail};`;
const insertOption = (o, tail = "") => `INSERT INTO menu_customizations (menu_item_id, kind, name, price_amount, is_default, available, sort_order)
  SELECT m.id, ${q(o.kind)}, ${q(o.name)}, ${o.price}, ${o.isDefault}, true, ${o.sort} FROM menu_items m WHERE m.slug = ${q(o.item)} ${tail};`;

if (replace) {
  // 1. Dishes that are not on the official menu: archived when something refers to them, otherwise deleted.
  sql.push(`UPDATE menu_items m SET archived_at = coalesce(archived_at, now()), available = false, featured = false, bestseller = false, new_arrival = false
    WHERE slug NOT IN (${list(slugs)}) AND ${USED_ITEM};`);
  sql.push(`DELETE FROM menu_items m WHERE slug NOT IN (${list(slugs)}) AND NOT ${USED_ITEM};`);
  // 2. Old portions and add-ons, including the invented ones on dishes whose name is also on the official menu.
  sql.push(`UPDATE menu_customizations SET archived_at = coalesce(archived_at, now()), is_default = false WHERE id IN (SELECT menu_customization_id FROM order_item_customizations);`);
  sql.push(`DELETE FROM menu_customizations WHERE id NOT IN (SELECT menu_customization_id FROM order_item_customizations WHERE menu_customization_id IS NOT NULL);`);
  // 3. Old categories step aside so their names are free, then the official ones are written.
  sql.push(`UPDATE food_categories SET name = left(name, 60) || ' (old ' || left(id::text, 8) || ')', active = false, sort_order = 9000 WHERE slug NOT IN (${list(catSlugs)});`);
  for (const c of categories) sql.push(insertCategory(c, "").replace(/;$/, ` ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, image_url = EXCLUDED.image_url, sort_order = EXCLUDED.sort_order, active = true;`));
  // 4. Dishes. The old "was" price goes first: it may be lower than the new price, which the database refuses.
  sql.push("UPDATE menu_items SET original_price = NULL WHERE original_price IS NOT NULL;");
  for (const i of items) sql.push(insertItem(i, "").replace(/;$/, ` ON CONFLICT (slug) DO UPDATE SET category_id = EXCLUDED.category_id, name = EXCLUDED.name, description = EXCLUDED.description,
    image_url = EXCLUDED.image_url, diet_type = EXCLUDED.diet_type, base_price = EXCLUDED.base_price, available = true, featured = EXCLUDED.featured, sort_order = EXCLUDED.sort_order,
    bestseller = false, new_arrival = false, long_description = NULL, dietary_info = NULL, prep_time_minutes = NULL, archived_at = NULL;`));
  for (const o of options) sql.push(insertOption(o));
  // 5. Old categories that are now empty and that no coupon names.
  sql.push(`DELETE FROM food_categories c WHERE slug NOT IN (${list(catSlugs)}) AND NOT EXISTS (SELECT 1 FROM menu_items m WHERE m.category_id = c.id) AND NOT EXISTS (SELECT 1 FROM coupon_targets t WHERE t.category_id = c.id);`);
  // The result must be exactly the official menu.
  sql.push(`DO $$ BEGIN
    IF (SELECT count(*) FROM menu_items WHERE archived_at IS NULL) <> ${items.length} THEN RAISE EXCEPTION 'Dish count is wrong'; END IF;
    IF (SELECT count(*) FROM food_categories WHERE active) <> ${categories.length} THEN RAISE EXCEPTION 'Category count is wrong'; END IF;
    IF (SELECT count(*) FROM menu_customizations WHERE archived_at IS NULL) <> ${options.length} THEN RAISE EXCEPTION 'Portion count is wrong'; END IF;
  END $$;`);
} else {
  // Only what is missing. A dish the restaurant removed is still there (archived), so it is not "missing".
  sql.push(`CREATE TEMP TABLE missing ON COMMIT DROP AS SELECT s.slug FROM (VALUES ${slugs.map((s) => `(${q(s)})`).join(",")}) s(slug) WHERE NOT EXISTS (SELECT 1 FROM menu_items m WHERE m.slug = s.slug);`);
  for (const c of categories) {
    const mine = items.filter((i) => i.category === c.slug).map((i) => i.slug);
    sql.push(insertCategory(c, `WHERE EXISTS (SELECT 1 FROM missing WHERE slug IN (${list(mine)})) ON CONFLICT DO NOTHING`));
  }
  for (const i of items) sql.push(insertItem(i, `AND EXISTS (SELECT 1 FROM missing WHERE slug = ${q(i.slug)})`));
  for (const o of options) sql.push(insertOption(o, `AND EXISTS (SELECT 1 FROM missing WHERE slug = ${q(o.item)})`));
  for (const i of items) if (image("items", i.slug)) sql.push(`UPDATE menu_items SET image_url = ${q(image("items", i.slug))} WHERE slug = ${q(i.slug)} AND image_url IS NULL;`);
  for (const c of categories) if (image("categories", c.slug)) sql.push(`UPDATE food_categories SET image_url = ${q(image("categories", c.slug))} WHERE slug = ${q(c.slug)} AND image_url IS NULL;`);
}

sql.push(`DO $$ BEGIN IF (${fingerprint}) IS DISTINCT FROM (SELECT fp FROM before_import) THEN RAISE EXCEPTION 'Customer, order, payment or booking data would change. Nothing was imported.'; END IF; END $$;`);
if (replace) {
  sql.push(`INSERT INTO audit_logs (actor_type, action, entity_type, before_state, after_state)
    SELECT 'SYSTEM', '${MARK}', 'menu', jsonb_build_object('categories', cats, 'dishes', dishes), jsonb_build_object('categories', ${categories.length}, 'dishes', ${items.length}, 'source', ${q(SOURCE.file)}) FROM before_import;`);
}
sql.push(`SELECT 'before: ' || cats || ' categories, ' || dishes || ' dishes' FROM before_import;`);
sql.push(`SELECT 'after:  ' || (SELECT count(*) FROM food_categories WHERE active) || ' categories, ' || (SELECT count(*) FROM menu_items WHERE archived_at IS NULL) || ' dishes, ' || (SELECT count(*) FROM menu_customizations WHERE archived_at IS NULL) || ' portions; ' || (SELECT count(*) FROM menu_items WHERE archived_at IS NOT NULL) || ' archived; ' || (SELECT count(*) FROM menu_items WHERE archived_at IS NULL AND image_url IS NOT NULL) || ' with a photo';`);
sql.push(DRY ? "ROLLBACK;" : "COMMIT;");

console.log(`${DB}: ${first ? "first import (the old menu is replaced)" : REPLACE ? "replacing again from the PDF; admin edits are discarded" : "already imported; only adding what is missing"}${DRY ? " [dry run]" : ""}`);
if (!DRY) {
  const dir = join(ROOT, "backups");
  mkdirSync(dir, { recursive: true });
  const name = `${DB}-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`;
  const dump = run(`pg_dump -U "$POSTGRES_USER" -Fc ${DB}`, "", "buffer");
  writeFileSync(join(dir, name), dump);
  // A readable table of contents that includes the orders table means the dump is complete enough to restore.
  const toc = execFileSync("docker", ["exec", "-i", CONTAINER, "pg_restore", "--list"], { input: dump, encoding: "utf8" });
  if (!/TABLE DATA public orders/.test(toc) || statSync(join(dir, name)).size !== dump.length) throw new Error("The backup could not be verified. Nothing was changed.");
  console.log(`backup: backups/${name}`);
}
console.log(psql(sql.join("\n")));
