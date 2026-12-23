// Coupons end to end in two real browsers: Admin → database → customer cart → checkout → order → admin analytics.
//   E2E_DB=caffino_grand_e2e node e2e/coupon-flow.mjs <api log>
// Requires web on :3000 and the API on :8080 started with POSTGRES_DB=<E2E_DB> (local profile; OTPs go to its log;
// Razorpay off, so the order is paid at pickup and no payment provider is contacted).
//
// Safety: every database fixture refuses unless E2E_DB names an isolated test database (never the business one).
// The run refuses to start if that database already holds coupons, and afterwards removes what it made: the
// temporary "E2E Test" dishes, the orders placed on them and the coupons; online ordering is put back as it was.
// (The test customer and the temporary Owner account are left in the test database.)
//
// The journey (the steps in the task): the Owner creates WELCOME10 (10% off, minimum order ₹300, maximum discount
// ₹150, 100 uses) in the admin; a customer puts ₹500 of dishes in the cart, sees the offer, applies the code and
// gets ₹50 off (₹450); the coupon and discount carry to checkout; the order is placed; the redemption count goes
// up by one and shows in the coupon's analytics and history; using it again beyond its limit is refused. Unknown,
// expired, disabled and below-minimum codes are each refused with their own message.
//
// Step 17 note: the task sets "maximum uses 100", which cannot be used up in one run, so the coupon also has
// "1 use per customer" and the same customer's second attempt is the "beyond its configured limit" case.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";
import { cleanupMenu, E2E_OWNER, E2E_STAFF_PASSWORD, openOrdering, psql, resetLoginRateLimits, restoreOrdering, seedMenu, seedOwner } from "./fixtures.mjs";

const apiLog = process.argv[2];
if (!apiLog) throw new Error("Usage: E2E_DB=caffino_grand_e2e node e2e/coupon-flow.mjs <api log>");
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "design", "screenshots", "coupons"); mkdirSync(OUT, { recursive: true });
const PHONE = "94" + String(Date.now()).slice(-8);
const CODES = ["WELCOME10", "EXPIRED5", "OFF5", "MIN900"];

const problems = []; let passed = 0;
const pass = (m) => { passed++; console.log("PASS " + m); };
const fail = (m) => { problems.push(m); console.log("PROBLEM " + m); };
const visible = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length)`;
const tools = (page) => {
  const ev = (e) => page.eval(e);
  return {
    ev,
    hydrated: (sel) => page.waitFor(`(() => { const el = ${visible(sel)}[0]; return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps')); })()`, "ready " + sel, 90000),
    type: async (sel, value) => { await ev(`(() => { const i = ${visible(sel)}[0]; i.focus(); i.select?.(); })()`); await page.send("Input.insertText", { text: value }); },
    click: (sel, text) => ev(`(() => { const el = ${visible(sel)}.filter((e) => !e.disabled).find((e) => (e.getAttribute('aria-label') ?? e.textContent).trim().startsWith(${JSON.stringify(text)})); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`),
    must: async function (sel, text) { if (!(await this.click(sel, text))) throw new Error(`no visible enabled ${sel} "${text}"`); },
    has: (text) => `document.body.innerText.includes(${JSON.stringify(text)})`,
    shot: async (name, full = false) => writeFileSync(join(OUT, name + ".png"), await page.screenshot(full)),
    /** Types into the field whose label starts with the text (inside the open dialog). */
    field: async (label, value) => {
      const ok = await ev(`(() => { const l = [...document.querySelectorAll('dialog[open] label')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); const i = l && (document.getElementById(l.htmlFor) ?? l.querySelector('input,textarea')); if (!i) return false; i.scrollIntoView({ block: 'center' }); i.focus(); i.select?.(); return true; })()`);
      if (!ok) throw new Error("field not found: " + label);
      await page.send("Input.insertText", { text: String(value) });
    },
  };
};
const api = (page, method, path, body) => page.eval(`fetch(${JSON.stringify(API + path)}, { method: ${JSON.stringify(method)}, credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} }).then(async (r) => JSON.stringify({ status: r.status, body: await r.json().catch(() => null) }))`).then(JSON.parse);
const db = (sql) => psql(sql).trim();

// ---------- guard and starting state ----------
const already = Number(db("SELECT count(*) FROM coupons"));
if (already) throw new Error(`The test database already has ${already} coupon(s); this run only starts from a database without coupons.`);
seedMenu();
db(`INSERT INTO menu_items (category_id, name, slug, description, diet_type, base_price, available, sort_order)
    SELECT id, 'E2E Test Combo', 'e2e-test-combo', 'Temporary test dish', 'VEG', 250.00, true, 1 FROM food_categories WHERE slug = 'e2e-test-dishes'`);
const orderingBefore = openOrdering();
seedOwner(); resetLoginRateLimits();

const staff = await launch(9431); const s = tools(staff);
const customer = await launch(9432); const c = tools(customer);
const TOTAL = `(${visible("[data-testid=total-payable]")}[0]?.innerText ?? '')`;
const BILL = `(${visible("dl")}.find((d) => d.innerText.includes('Subtotal'))?.innerText.replace(/\\s+/g, ' ') ?? '')`;
const APPLIED = `(${visible("[data-coupon-applied]")}[0]?.innerText.replace(/\\s+/g, ' ') ?? '')`;
const COUPON_ALERT = `(${visible("form [role=alert]")}[0]?.innerText.replace(/\\s+/g, ' ') ?? '')`;
const applyCode = async (code) => {
  await c.hydrated('input[placeholder="Coupon code"]');
  await c.type('input[placeholder="Coupon code"]', code);
  await c.must("button", "Apply");
};
const refusal = async (code, expected) => {
  await applyCode(code);
  await customer.waitFor(`${COUPON_ALERT}.includes(${JSON.stringify(code.toUpperCase())})`, "answer for " + code, 30000);
  const said = await c.ev(COUPON_ALERT);
  const total = await c.ev(TOTAL);
  await c.must("button", "Remove");
  await customer.waitFor(`${visible('input[placeholder="Coupon code"]')}.length > 0 && ${COUPON_ALERT} === ''`, "coupon removed", 30000);
  return { ok: said.includes(expected) && total.includes("500"), said, total };
};
const openCouponsPage = async () => {
  await staff.go(BASE + "/admin/coupons", 3000);
  await staff.waitFor(`(() => { const b = [...document.querySelectorAll('main button')].find((x) => x.textContent.trim() === 'Create coupon'); return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps')); })()`, "coupons page", 90000);
};

try {
  // ---------- 1. Admin creates WELCOME10 (steps 1–6) ----------
  await staff.viewport(1440, 900);
  await staff.go(BASE + "/admin/login", 2500); await s.hydrated("#email");
  await s.type("#email", E2E_OWNER); await s.type("#password", E2E_STAFF_PASSWORD);
  await s.must("button", "Sign in");
  await staff.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "Owner signed in", 30000);
  const navHasCoupons = await s.ev(`[...document.querySelectorAll('nav a')].some((a) => a.textContent.trim() === 'Coupons & offers' && a.getAttribute('href') === '/admin/coupons')`);
  await openCouponsPage();
  await s.shot("01-admin-coupons-empty");
  await s.must("main button", "Create coupon");
  await staff.waitFor(`!!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').innerText.includes('Basic information')`, "coupon form", 30000); await sleep(600);
  await s.field("Coupon code", "welcome10");
  await s.field("Title", "Welcome offer");
  await s.field("Description", "10% off your order");
  await s.field("Percentage off", "10");
  await s.field("Maximum discount", "150");
  await s.field("Minimum order", "300");
  await s.field("Total uses", "100");
  await s.field("Uses per customer", "1");
  const listed = await s.ev(`(() => { const sw = [...document.querySelectorAll('dialog[open] [role=switch]')].find((b) => document.getElementById(b.getAttribute('aria-labelledby'))?.textContent === 'Show under Available offers'); if (!sw) return false; sw.scrollIntoView({ block: 'center' }); sw.click(); return true; })()`);
  if (!listed) throw new Error("the Available offers switch was not found");
  await sleep(300);
  await s.shot("02-admin-create-coupon-form");
  await s.must("dialog[open] button", "Create coupon");
  await staff.waitFor(`!document.querySelector('dialog[open]') && [...document.querySelectorAll('main table tbody tr')].some((r) => r.innerText.includes('WELCOME10'))`, "WELCOME10 listed", 30000); await sleep(600);
  const row = await s.ev(`[...document.querySelectorAll('main table tbody tr')].find((r) => r.innerText.includes('WELCOME10')).innerText.replace(/\\s+/g, ' ')`);
  const stored = db("SELECT code::text || '|' || discount_type || '|' || discount_value || '|' || max_discount_amount || '|' || min_order_amount || '|' || usage_limit_total || '|' || usage_limit_per_customer || '|' || active || '|' || listed FROM coupons");
  await s.shot("03-admin-coupon-created");
  if (!navHasCoupons || stored !== "WELCOME10|PERCENT|10.00|150.00|300.00|100|1|t|t" || !/10% off, up to ₹150/.test(row) || !/0 \/ 100/.test(row) || !/Active/.test(row))
    fail(`create: nav ${navHasCoupons}, database "${stored}", row "${row}"`);
  else pass(`steps 1–6: the Owner created WELCOME10 in Admin → Coupons & offers (typed as "welcome10", stored in capitals); database: ${stored}; listed as "${row.slice(0, 80).trim()}"`);

  // More coupons for the refusal cases, made as the Owner through the same admin API the form uses.
  const base = { discountType: "PERCENT", discountValue: 5, fulfilmentScope: "BOTH", active: true, listed: false };
  const made = [
    await api(staff, "POST", "/api/v1/admin/coupons", { ...base, code: "EXPIRED5", validFrom: new Date(Date.now() - 2 * 86400e3).toISOString(), validUntil: new Date(Date.now() - 86400e3).toISOString() }),
    await api(staff, "POST", "/api/v1/admin/coupons", { ...base, code: "OFF5", active: false }),
    await api(staff, "POST", "/api/v1/admin/coupons", { ...base, code: "MIN900", minOrderAmount: 900 }),
  ];
  if (made.some((m) => m.status !== 201)) throw new Error("could not create the refusal-case coupons: " + JSON.stringify(made.map((m) => [m.status, m.body?.error])));

  // ---------- 2. Customer: ₹500 in the cart, the offer, the code (steps 7–11) ----------
  await customer.viewport(1440, 900);
  await customer.go(BASE + "/menu", 3000);
  await customer.waitFor(`[...document.querySelectorAll('article')].some((a) => a.innerText.includes('E2E Test Combo') && !!a.querySelector('button[aria-label^="Add"]') && Object.keys(a.querySelector('button[aria-label^="Add"]')).some((k) => k.startsWith('__reactProps')))`, "the test dish on the menu", 90000);
  await c.ev(`[...document.querySelectorAll('article')].find((a) => a.innerText.includes('E2E Test Combo')).querySelector('button[aria-label^="Add"]').click()`);
  await customer.waitFor(`!!document.querySelector('a[aria-label="Cart, 1 item"]')`, "one item in the cart", 30000);
  await customer.go(BASE + "/cart", 3000);
  await customer.waitFor(`${TOTAL}.includes('250')`, "cart priced", 90000);
  await c.ev(`${visible("li")}.find((li) => li.innerText.includes('E2E Test Combo')).querySelector('button[aria-label^="Increase"]').click()`);
  await customer.waitFor(`${TOTAL}.includes('500')`, "cart total ₹500", 30000);

  // Available offers: the listed coupon only, eligible at ₹500.
  await customer.waitFor(`${visible("button")}.some((b) => b.textContent.includes('View available offers (1)'))`, "available offers link", 30000);
  await c.must("button", "View available offers");
  await customer.waitFor(c.has("Saves ₹50 on this cart"), "offer details", 20000);
  const offerText = await c.ev(`${visible("ul li")}.find((li) => li.innerText.includes('WELCOME10'))?.innerText.replace(/\\s+/g, ' ') ?? ''`);
  const leaked = await c.ev(`['EXPIRED5', 'OFF5', 'MIN900'].filter((x) => document.body.innerText.includes(x)).join(',')`);
  await c.shot("04-cart-available-offers");
  if (!/10% off, up to ₹150/.test(offerText) || !/Minimum order ₹300/.test(offerText) || leaked) fail(`offers: "${offerText}", unlisted codes shown: "${leaked}"`);
  else pass(`steps 7–8: ₹500 of dishes in the cart; Available offers shows only the listed coupon: "${offerText.slice(0, 110).trim()}…"`);

  // A guest's code is kept, not refused, and not yet discounted.
  await applyCode("welcome10");
  await customer.waitFor(c.has("WELCOME10 saved."), "guest notice", 30000);
  const guestTotal = await c.ev(TOTAL);
  await c.shot("05-cart-guest-coupon-kept-until-login");
  await c.must("button", "Proceed to Checkout");
  await customer.waitFor(`location.pathname === '/login' && location.search.includes('next=%2Fcheckout')`, "login", 30000);
  await c.hydrated("#phone"); await c.type("#phone", PHONE);
  const logStart = readFileSync(apiLog, "utf8").length;
  await c.must("button", "Send OTP");
  await customer.waitFor(c.has("Enter the OTP"), "OTP step", 30000);
  let otp; for (let i = 0; i < 60 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) throw new Error("OTP not found in the development log");
  await c.type('input[aria-label="Digit 1 of 6"]', otp);
  await c.must("button", "Verify");
  await customer.waitFor(`location.pathname === '/checkout'`, "checkout after login", 60000);
  if (!guestTotal.includes("500")) fail("a guest's cart was discounted before login: " + guestTotal);

  // Logged in: back to the cart for steps 9–11.
  await customer.go(BASE + "/cart", 3000);
  await customer.waitFor(`${APPLIED}.includes('WELCOME10')`, "coupon applied in the cart", 90000);
  const cart = { applied: await c.ev(APPLIED), bill: await c.ev(BILL), total: await c.ev(TOTAL) };
  await c.shot("06-cart-coupon-applied");
  await customer.viewport(390, 844); await sleep(900);
  await c.shot("07-cart-coupon-applied-phone", true);
  const phoneOverflow = await c.ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  await customer.viewport(1440, 900); await sleep(600);
  if (!/WELCOME10 — 10% off, up to ₹150 applied/.test(cart.applied) || !/You save ₹50/.test(cart.applied) || !/Subtotal ₹500 Coupon discount \(WELCOME10\) – ₹50/.test(cart.bill) || !cart.total.includes("450") || phoneOverflow > 0)
    fail(`cart: "${cart.applied}", bill "${cart.bill}", total "${cart.total}", phone overflow ${phoneOverflow}px`);
  else pass(`steps 9–11: WELCOME10 applied in the cart: "${cart.applied.replace(/ Remove.*$/, "")}"; bill "${cart.bill}"; no sideways scroll at phone width`);

  // ---------- 3. Refusals: unknown, expired, disabled, below the minimum ----------
  await c.must("button", "Remove");
  await customer.waitFor(`${TOTAL}.includes('500') && ${visible('input[placeholder="Coupon code"]')}.length > 0`, "coupon removed, total back to ₹500", 30000);
  const removedBill = await c.ev(BILL);
  const cases = [
    ["NOSUCH", "This coupon code is not valid."],
    ["EXPIRED5", "This coupon has expired."],
    ["OFF5", "This coupon is not available right now."],
    ["MIN900", "Add items worth ₹900 or more to use this coupon."],
  ];
  const answers = [];
  for (const [code, expected] of cases) answers.push([code, await refusal(code, expected)]);
  await applyCode("EXPIRED5");
  await customer.waitFor(`${COUPON_ALERT}.includes('EXPIRED5')`, "expired shown", 30000);
  await c.shot("08-cart-coupon-refused");
  await c.must("button", "Remove");
  await customer.waitFor(`${COUPON_ALERT} === ''`, "cleared", 30000);
  const bad = answers.filter(([, a]) => !a.ok);
  if (removedBill.includes("Coupon discount") || bad.length) fail(`refusals: after removing "${removedBill}"; ${bad.map(([k, a]) => `${k} → "${a.said}" total ${a.total}`).join("; ")}`);
  else pass(`removing the coupon restores ₹500; each bad code is refused with its own message and takes nothing off: ${answers.map(([k, a]) => `${k} → "${a.said.replace(k + ": ", "").replace(/ Remove.*$/, "")}"`).join("; ")}`);

  // ---------- 4. Checkout and order (steps 12–14) ----------
  await applyCode("WELCOME10");
  await customer.waitFor(`${APPLIED}.includes('WELCOME10') && ${TOTAL}.includes('450')`, "coupon applied again", 30000);
  await c.must("button", "Proceed to Checkout");
  await customer.waitFor(`location.pathname === '/checkout'`, "checkout", 60000);
  await customer.waitFor(`${APPLIED}.includes('WELCOME10') && ${visible("button")}.some((b) => b.textContent.includes('Place Order') && b.textContent.includes('450'))`, "checkout with the coupon", 90000);
  const checkout = { applied: await c.ev(APPLIED), bill: await c.ev(BILL), button: await c.ev(`${visible("button")}.find((b) => b.textContent.includes('Place Order')).textContent.trim()`) };
  await c.hydrated('input[autocomplete="name"]');
  await c.type('input[autocomplete="name"]', "Asha Test");
  await sleep(400);
  await c.shot("09-checkout-coupon-kept", true);
  if (!/WELCOME10/.test(checkout.applied) || !/– ₹50/.test(checkout.bill) || !/450/.test(checkout.button)) fail(`checkout: "${checkout.applied}", "${checkout.bill}", "${checkout.button}"`);
  else pass(`steps 12–13: the coupon and discount carried to checkout: "${checkout.bill}"; button "${checkout.button}"`);

  await c.must("button", "Place Order");
  await customer.waitFor(`/^\\/orders\\/\\d+$/.test(location.pathname)`, "order placed", 60000);
  const orderNumber = Number(await c.ev("location.pathname.split('/').pop()"));
  await customer.waitFor(c.has("Order placed!"), "order page", 30000); await sleep(800);
  await c.shot("10-order-placed-with-coupon", true);
  const order = db(`SELECT subtotal_amount || '|' || discount_amount || '|' || total_amount || '|' || coupon_code FROM orders WHERE order_number = ${orderNumber}`);
  const redemption = db(`SELECT count(*) || '|' || coalesce(min(r.discount_amount)::text, '') || '|' || coalesce(min(r.status), '') || '|' || coalesce(min(r.order_subtotal)::text, '') FROM coupon_redemptions r JOIN coupons c ON c.id = r.coupon_id WHERE c.code = 'WELCOME10'`);
  if (order !== "500.00|50.00|450.00|WELCOME10" || redemption !== "1|50.00|APPLIED|500.00") fail(`order #${orderNumber}: "${order}"; redemptions "${redemption}"`);
  else pass(`steps 14–15: order #${orderNumber} placed (pay at pickup); the server stored subtotal 500, discount 50, total 450, coupon WELCOME10; redemptions went from 0 to 1`);

  // ---------- 5. Admin sees the redemption (step 16) ----------
  await openCouponsPage();
  await staff.waitFor(`[...document.querySelectorAll('main table tbody tr')].some((r) => r.innerText.includes('WELCOME10') && /1 \\/ 100/.test(r.innerText))`, "usage 1 / 100", 30000);
  const tiles = await s.ev(`document.querySelector('main').innerText.replace(/\\s+/g, ' ').slice(0, 260)`);
  await s.shot("11-admin-list-after-redemption");
  await s.must("main table button", "View coupon WELCOME10");
  await staff.waitFor(`!!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').innerText.includes('Redemption history') && document.querySelector('dialog[open]').innerText.includes('#${orderNumber}')`, "coupon details", 30000); await sleep(600);
  const detail = await s.ev(`document.querySelector('dialog[open]').innerText.replace(/\\s+/g, ' ')`);
  await s.ev(`document.querySelector('dialog[open] [data-drawer-body]')?.scrollTo(0, 99999)`); await sleep(500);
  await s.shot("12-admin-coupon-analytics-and-history");
  if (!/Times redeemed 1/.test(detail) || !/Unique customers 1/.test(detail) || !/Discount given ₹50/.test(detail) || !/Order value ₹450/.test(detail) || !detail.includes(`#${orderNumber}`) || !/Asha Test/.test(detail) || !/Redeemed/.test(detail))
    fail(`admin analytics: "${detail.slice(0, 700)}"`);
  else pass(`step 16: the admin list shows 1 / 100 (${tiles.match(/Redemptions \d+/)?.[0] ?? "?"}, ${tiles.match(/Discount given ₹[\d,]+/)?.[0] ?? "?"}); the coupon's details show Times redeemed 1, Unique customers 1, Discount given ₹50, Order value ₹450 and order #${orderNumber} for Asha Test in the history`);

  // ---------- 6. Reuse beyond the limit is refused (steps 17–18) ----------
  await customer.go(BASE + "/menu", 3000);
  await customer.waitFor(`[...document.querySelectorAll('article')].some((a) => a.innerText.includes('E2E Test Combo') && !!a.querySelector('button[aria-label^="Add"]') && Object.keys(a.querySelector('button[aria-label^="Add"]')).some((k) => k.startsWith('__reactProps')))`, "menu again", 90000);
  await c.ev(`[...document.querySelectorAll('article')].find((a) => a.innerText.includes('E2E Test Combo')).querySelector('button[aria-label^="Add"]').click()`);
  await customer.waitFor(`!!document.querySelector('a[aria-label="Cart, 1 item"]')`, "one item in the new cart", 30000);
  await customer.go(BASE + "/cart", 3000);
  await customer.waitFor(`${TOTAL}.includes('250')`, "new cart priced", 90000);
  await c.ev(`${visible("li")}.find((li) => li.innerText.includes('E2E Test Combo')).querySelector('button[aria-label^="Increase"]').click()`);
  await customer.waitFor(`${TOTAL}.includes('500')`, "new cart total ₹500", 30000);
  const offersNow = await c.ev(`${visible("button")}.some((b) => b.textContent.includes('View available offers'))`);
  await applyCode("WELCOME10");
  await customer.waitFor(`${COUPON_ALERT}.includes('WELCOME10')`, "reuse answer", 30000);
  const reuse = { said: await c.ev(COUPON_ALERT), total: await c.ev(TOTAL), proceed: await c.ev(`${visible("button")}.find((b) => b.textContent.includes('Proceed to Checkout')).disabled`) };
  await c.shot("13-cart-reuse-refused");
  // And the server refuses the order itself, whatever the browser says the total is.
  const lines = [{ menuItemId: db("SELECT id FROM menu_items WHERE slug = 'e2e-test-combo'"), addOnIds: [], quantity: 2 }];
  const forced = await customer.eval(`fetch(${JSON.stringify(API + "/api/v1/customers/me/orders")}, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID(), 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') }, body: ${JSON.stringify(JSON.stringify({ lines, customerName: "Asha Test", fulfilmentType: "SELF_PICKUP", paymentMethod: "PAY_AT_PICKUP", couponCode: "WELCOME10", expectedTotal: 450 }))} }).then(async (r) => JSON.stringify({ status: r.status, code: (await r.json().catch(() => null))?.error?.code }))`).then(JSON.parse);
  const after = db("SELECT (SELECT count(*) FROM orders) || '|' || (SELECT count(*) FROM coupon_redemptions)");
  if (!reuse.said.includes("You have already used this coupon.") || !reuse.total.includes("500") || reuse.proceed !== true || forced.status !== 422 || forced.code !== "COUPON_ALREADY_USED" || after !== "1|1" || offersNow)
    fail(`reuse: "${reuse.said}", total ${reuse.total}, checkout disabled ${reuse.proceed}, forced order ${forced.status} ${forced.code}, database orders|redemptions ${after}, still offered ${offersNow}`);
  else pass(`steps 17–18: the same customer's second use is refused in the cart ("You have already used this coupon."), nothing is taken off (₹500), checkout is blocked until the code is removed, the offer is no longer shown to them, and an order sent straight to the server with the code is refused (422 COUPON_ALREADY_USED); still 1 order and 1 redemption`);
} finally {
  await staff.close(); await customer.close();
  try {
    cleanupMenu(); // the orders on the test dishes (with their redemptions), then the dishes
    db(`DELETE FROM coupons WHERE code::text IN (${CODES.map((x) => `'${x}'`).join(",")})`);
    // The test customer and the temporary Owner stay in the test database: accounts are never deleted by a script.
    restoreOrdering(orderingBefore);
    const left = db("SELECT (SELECT count(*) FROM coupons) || ' coupons, ' || (SELECT count(*) FROM coupon_redemptions) || ' redemptions, ' || (SELECT count(*) FROM orders) || ' orders, ' || (SELECT count(*) FROM menu_items WHERE slug LIKE 'e2e-test-%') || ' test dishes; online ordering ' || CASE WHEN (SELECT accepting_orders FROM restaurant_settings) THEN 'on' ELSE 'off' END");
    console.log("clean-up: the test database is back to " + left);
  } catch (e) { fail("clean-up failed: " + e.message); }
}
console.log(`${passed} checks passed, ${problems.length} problem(s); screenshots in docs/design/screenshots/coupons`);
process.exit(problems.length ? 1 : 0);
