// Cart and checkout on the official menu, over HTTP against the DEMO database: every dish priced by the server,
// portions, add-ons, quantities, coupon, unavailable / MRP / unknown dishes refused, tampered prices ignored, one
// real order placed, and its price snapshot kept when the menu changes.
//
// Safety: it refuses to run unless the API is connected to a database whose name ends in "_demo" and to no other
// application database. The temporary add-on, coupon and order are removed afterwards (the test customer stays).
//   node e2e/official-menu-orders.mjs <api log>      (the login code is read from the API's local log)
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const API = "http://localhost:8080/api/v1";
const ORIGIN = "http://localhost:3000";
const log = process.argv[2];
const sql = (db, q) => execFileSync("docker", ["exec", "-i", "caffino-grand-postgres-1", "psql", "-U", "caffino", "-d", db, "-v", "ON_ERROR_STOP=1", "-qtA"], { input: q, encoding: "utf8" }).trim();
const dbs = sql("postgres", "SELECT datname FROM pg_stat_activity WHERE datname LIKE 'caffino%' AND application_name NOT LIKE 'psql%' GROUP BY 1").split(/\s+/).filter(Boolean);
if (!log || dbs.length !== 1 || !dbs[0].endsWith("_demo")) {
  console.error(`Refusing to run: give the API log, and connect the API to the demo database only (found: ${dbs.join(", ") || "none"}).`);
  process.exit(1);
}
const db = (q) => sql(dbs[0], q);

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) { passed++; console.log("PASS " + name); } else { failed++; console.log(`FAIL ${name} ${detail}`); } };
const jar = new Map();
async function call(method, path, body, headers = {}) {
  const r = await fetch(API + path, { method, headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "X-XSRF-TOKEN": decodeURIComponent(jar.get("XSRF-TOKEN") ?? ""), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const c of r.headers.getSetCookie()) { const [k, ...v] = c.split(";")[0].split("="); jar.set(k, v.join("=")); }
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
}
const line = (item, quantity, o = {}) => ({ menuItemId: item.id, portionId: null, addOnIds: [], quantity, ...o });
const quote = async (lines, couponCode) => (await call("POST", "/cart/quote", { lines, couponCode })).data;
const money = (n) => n.toFixed(2);

const items = (await call("GET", "/public/menu/items")).data;
const bySlug = (s) => items.find((i) => i.slug === s);
const detail = async (s) => (await call("GET", `/public/menu/items/${s}`)).data;

// Every dish on the menu, in carts of 50 lines: the server's unit price is the published price.
{
  const wrong = [];
  for (let k = 0; k < items.length; k += 50) {
    const part = items.slice(k, k + 50);
    const lines = await Promise.all(part.map(async (i) => line(i, 1, { portionId: i.hasOptions ? (await detail(i.slug)).portions.find((p) => p.isDefault)?.id ?? null : null })));
    const q = await quote(lines);
    part.forEach((i, n) => {
      const l = q.lines[n]; const mrp = Number(i.price) === 0;
      if (mrp ? l.issue !== "PRICE_ON_REQUEST" : l.issue || l.unitPrice !== i.price) wrong.push(`${i.name}: ${l.issue ?? l.unitPrice}`);
    });
  }
  check(`all ${items.length} dishes: server price equals the published price; MRP items are refused`, wrong.length === 0, wrong.slice(0, 5).join("; "));
}

const soup = bySlug("corn-soup"), roti = bySlug("butter-roti"), paneer = bySlug("paneer-tikka");
const tandoori = await detail("chicken-tandoori");
const full = tandoori.portions.find((p) => p.name === "Full");
const couponsBefore = db("SELECT count(*) FROM coupons WHERE code = 'E2EMENU10'");
if (couponsBefore !== "0") throw new Error("coupon E2EMENU10 already exists");
let orderNumber = null;
try {
  const addOn = db(`INSERT INTO menu_customizations (menu_item_id, kind, name, price_amount) VALUES ('${paneer.id}', 'ADD_ON', 'E2E Extra Mint Chutney', 20) RETURNING id`);
  db("INSERT INTO coupons (code, discount_type, discount_value, name) VALUES ('E2EMENU10', 'PERCENT', 10, 'E2E')");

  let q = await quote([line(tandoori.item, 1, { portionId: full.id })]);
  check(`portion: Chicken Tandoori Full is ₹${full.price}, not the Half price`, q.charges.subtotal === full.price && full.price !== tandoori.item.price, q.charges.subtotal);
  q = await quote([line(tandoori.item, 1)]);
  check("a dish with portions needs a portion", q.lines[0].issue === "PORTION_REQUIRED");
  q = await quote([line(paneer, 2, { addOnIds: [addOn] })]);
  check("add-on and quantity are priced by the server", q.charges.subtotal === money((Number(paneer.price) + 20) * 2), q.charges.subtotal);
  const three = await quote([line(roti, 3)]), two = await quote([line(roti, 2)]);
  check("quantity up and down changes the subtotal", three.charges.subtotal === money(Number(roti.price) * 3) && two.charges.subtotal === money(Number(roti.price) * 2));
  const cart = [line(soup, 1), line(roti, 4), line(tandoori.item, 1, { portionId: full.id }), line(paneer, 1, { addOnIds: [addOn] })];
  const subtotal = Number(soup.price) + Number(roti.price) * 4 + Number(full.price) + Number(paneer.price) + 20;
  q = await quote(cart);
  check(`mixed cart subtotal ₹${money(subtotal)}`, q.charges.subtotal === money(subtotal), q.charges.subtotal);
  check("removing a line removes its price", (await quote(cart.slice(1))).charges.subtotal === money(subtotal - Number(soup.price)));
  q = await quote(cart.map((l) => ({ ...l, unitPrice: "1.00", price: "1.00", lineTotal: "1.00" })));
  check("prices sent by the browser are ignored", q?.charges.subtotal === money(subtotal), q?.charges.subtotal ?? "request refused");

  db(`UPDATE menu_items SET available = false WHERE id = '${soup.id}'`);
  q = await quote(cart);
  check("an unavailable dish blocks checkout and is left out of the total", q.lines[0].issue === "ITEM_UNAVAILABLE" && !q.checkoutReady && q.charges.subtotal === money(subtotal - Number(soup.price)));
  db(`UPDATE menu_items SET available = true WHERE id = '${soup.id}'`);
  q = await quote([line({ id: randomUUID() }, 1), line(roti, 1)]);
  check("a dish from the old menu left in a browser cart is reported, not an error", q.lines[0].issue === "ITEM_NOT_FOUND" && q.charges.subtotal === roti.price);

  // Checkout: sign in, place one order paid at pickup.
  const phone = "94" + String(Date.now()).slice(-8);
  await call("GET", "/public/restaurant");
  const start = readFileSync(log, "utf8").length;
  const asked = await call("POST", "/auth/customer/request-otp", { phone });
  let code; for (let i = 0; i < 40 && !code; i++) { code = readFileSync(log, "utf8").slice(start).match(/(\d{6}) is your Caffino Grand login OTP/)?.[1]; if (!code) await new Promise((r) => setTimeout(r, 250)); }
  const login = await call("POST", "/auth/customer/verify-otp", { phone, code });
  check("customer signs in", login.status === 200, `${asked.status}/${login.status} ${login.error?.code ?? ""}`);
  q = await quote(cart, "E2EMENU10");
  check("a 10% coupon is taken off by the server", q.charges.discountAmount === money(Math.round(subtotal * 10) / 100), `${q.charges.discountAmount} ${JSON.stringify(q.issues)}`);
  const total = q.charges.total;
  const body = { lines: cart, customerName: "Official Menu Testguest", fulfilmentType: "SELF_PICKUP", paymentMethod: "PAY_AT_PICKUP", couponCode: "E2EMENU10" };
  const place = (b) => call("POST", "/customers/me/orders", b, { "Idempotency-Key": randomUUID() });
  const tampered = await place({ ...body, expectedTotal: 1 });
  check("an order with a changed total is refused", tampered.error?.code === "PRICE_CHANGED", `${tampered.status} ${tampered.error?.code}`);
  const mrp = await place({ ...body, lines: [line(bySlug("water-bottle"), 1)], couponCode: null, expectedTotal: 0 });
  check("an MRP item cannot be checked out", /PRICE_ON_REQUEST|MRP/.test(JSON.stringify(mrp.error)), JSON.stringify(mrp.error));
  const placed = await place({ ...body, expectedTotal: Number(total) });
  orderNumber = placed.data?.orderNumber ?? null;
  check(`order placed for ₹${total}`, placed.status === 201, `${placed.status} ${JSON.stringify(placed.error ?? "")}`);
  if (orderNumber) {
    db(`UPDATE menu_items SET base_price = base_price + 50 WHERE id = '${roti.id}'`);
    const kept = db(`SELECT unit_price FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.order_number = ${orderNumber} AND oi.menu_item_id = '${roti.id}'`);
    db(`UPDATE menu_items SET base_price = base_price - 50 WHERE id = '${roti.id}'`);
    check("a later price change does not touch the placed order", kept === roti.price, kept);
  }
} finally {
  const o = `(SELECT id FROM orders WHERE customer_name = 'Official Menu Testguest')`;
  db(`BEGIN; UPDATE menu_items SET available = true WHERE id = '${soup.id}';
    DELETE FROM coupon_redemptions WHERE order_id IN ${o}; DELETE FROM payment_transactions WHERE payment_id IN (SELECT id FROM payments WHERE order_id IN ${o});
    DELETE FROM payments WHERE order_id IN ${o}; DELETE FROM orders WHERE id IN ${o};
    DELETE FROM coupons WHERE code = 'E2EMENU10'; DELETE FROM menu_customizations WHERE name = 'E2E Extra Mint Chutney'; COMMIT;`);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
