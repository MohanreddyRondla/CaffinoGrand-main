// Phase 6 ordering journey in real browsers (customer + staff in separate browser profiles):
// menu → cart → OTP login → checkout (drive-in, pay at pickup) → tracking with pickup code →
// kitchen board (accept, prepare, ready) → live update to the customer → "I've arrived" →
// counter cash collection → pickup-code handover (wrong code first) → completed; a second order is
// cancelled by the customer; kitchen staff see no Reject / Pause / Collect.
//
// Requires: web on :3000, API on :8080 (local profile; development SMS writes OTPs to its log),
// docker compose postgres + redis. Temporary "E2E Test" dishes, two temporary staff accounts and
// online ordering being switched on are all undone afterwards; the orders created are deleted.
//
// Usage: node e2e/ordering.mjs <api-log-path> [screenshot-dir]
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupMenu, cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, openOrdering, psql, restoreOrdering, seedMenu, seedStaff } from "./fixtures.mjs";

const [apiLog, outDir = mkdtempSync(join(tmpdir(), "cg-order-"))] = process.argv.slice(2);
if (!apiLog) throw new Error("Usage: node e2e/ordering.mjs <api-log-path> [screenshot-dir]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const PHONE = "93" + String(Date.now()).slice(-8);

const results = [];
const pass = (s) => { results.push(s); console.log("PASS " + s); };
const has = (s) => `document.body.innerText.includes(${JSON.stringify(s)})`;
/** Combines browser-side conditions (each a JS expression string) into one. */
const all = (...exprs) => exprs.map((e) => `(${e})`).join(" && ");

function helpers(page) {
  const click = (selector, label) => page.eval(`(() => {
    const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length && !e.disabled);
    const el = els.find(e => (e.getAttribute('aria-label') ?? e.textContent).trim().startsWith(${JSON.stringify(label)}));
    if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true;
  })()`);
  return {
    shot: async (name, full = false) => writeFileSync(join(outDir, name + ".png"), await page.screenshot(full)),
    click,
    mustClick: async (selector, label) => { if (!(await click(selector, label))) throw new Error(`No enabled visible ${selector} "${label}"`); },
    hydrated: (selector) => page.waitFor(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "hydration of " + selector),
    typeInto: async (selector, value) => {
      await page.eval(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select?.(); })()`);
      await page.send("Input.insertText", { text: value });
    },
    text: () => page.eval("document.body.innerText"),
  };
}

let customer, staff, before;
try {
  seedMenu();
  seedStaff();
  before = openOrdering();
  pass("seeded E2E dishes + temporary staff; online ordering switched on for the run");

  customer = await launch(9337);
  const c = helpers(customer);

  // ---------- Menu → cart ----------
  await customer.viewport(1440, 900);
  await customer.go(BASE + "/menu", 2500);
  await customer.waitFor(has("E2E Test Lassi"), "menu items");
  await customer.waitFor(`[...document.querySelectorAll('article')].some(a => a.innerText.includes('E2E Test Lassi') && !!a.querySelector('button[aria-label^="Add to Cart"]'))`, "Add to Cart on a simple dish");
  const thaliCard = await customer.eval(`[...document.querySelectorAll('article')].find(a => a.innerText.includes('E2E Test Thali'))?.innerText ?? ''`);
  if (!thaliCard.includes("Customize")) throw new Error("Dish with portions should offer 'Customize'");
  await customer.eval(`[...document.querySelectorAll('article')].find(a => a.innerText.includes('E2E Test Lassi')).querySelector('button').click()`);
  await customer.waitFor(`!!document.querySelector('a[aria-label="Cart, 1 item"]')`, "header cart count 1");
  pass("menu: one-tap Add to Cart for simple dishes, 'Customize' for dishes with portions; header count updates");

  await customer.go(BASE + "/menu/item/e2e-test-thali", 2500);
  await c.hydrated("input[type=checkbox]");
  await customer.eval(`[...document.querySelectorAll('label')].find(l => l.innerText.includes('Large')).querySelector('input').click()`);
  await customer.eval(`[...document.querySelectorAll('label')].find(l => l.innerText.includes('Extra Test Sauce')).querySelector('input').click()`);
  await c.mustClick("button", "Increase");
  await customer.waitFor(has("Add to Cart · ₹691"), "item total ₹691");
  await c.mustClick("button", "Add to Cart");
  await customer.waitFor(has("added to your cart"), "added toast");
  pass("item page: Large + add-on × 2 = ₹691 added to the cart");

  await customer.go(BASE + "/cart", 2500);
  // The cart's server quote is the run's first browser → API request (CSRF token, then POST /cart/quote).
  // Right after the API starts, that first call can take longer than the default 15 s while the API warms
  // up its connections (seen once in Phase 9.5 Step 4: the summary was still loading, no API error).
  // Same condition as before; only the upper limit is longer. It continues as soon as the total appears.
  await customer.waitFor(all(has("Order Summary"), `document.querySelector('[data-testid=total-payable]')?.innerText.includes('771')`), "cart total ₹771", 60000);
  await customer.eval(`[...document.querySelectorAll('input[name=fulfilment]')].find(i => i.value === 'DRIVE_IN').click()`);
  const deliveryDisabled = await customer.eval(`[...document.querySelectorAll('input[name=fulfilment]')].find(i => i.value === 'DELIVERY').disabled`);
  if (!deliveryDisabled) throw new Error("Delivery must not be selectable");
  await customer.eval(`document.querySelector('[aria-label="Increase Quantity of E2E Test Lassi"], button[aria-label^="Increase"]') && [...document.querySelectorAll('li')].find(li => li.innerText.includes('E2E Test Lassi')).querySelector('button[aria-label^="Increase"]').click()`);
  await customer.waitFor(`document.querySelector('[data-testid=total-payable]')?.innerText.includes('851')`, "cart total ₹851 after quantity change");
  await c.shot("01-cart-desktop", true);
  await customer.viewport(390, 844);
  await sleep(600);
  await c.shot("02-cart-mobile", true);
  await customer.viewport(1440, 900);
  pass("cart: server-priced total ₹771 → ₹851 after +1 lassi; drive-in chosen; delivery disabled");

  // ---------- Checkout needs login: OTP and back ----------
  await c.mustClick("button", "Proceed to Checkout");
  await customer.waitFor(`location.pathname === '/login' && location.search.includes('next=%2Fcheckout')`, "login with next=/checkout");
  await c.hydrated("#phone");
  await c.typeInto("#phone", PHONE.slice(-10));
  const logStart = readFileSync(apiLog, "utf8").length;
  await c.mustClick("button", "Send OTP");
  await customer.waitFor(has("Enter the OTP"), "OTP step");
  let otp;
  for (let i = 0; i < 40 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) throw new Error("OTP not found in the development log");
  await c.typeInto('input[aria-label="Digit 1 of 6"]', otp);
  await c.mustClick("button", "Verify");
  await customer.waitFor(`location.pathname === '/checkout'`, "back to checkout");
  await customer.waitFor(all(has("Contact details"), `!!document.querySelector('input[placeholder="e.g. TS 02 AB 1234"]')`), "checkout form with drive-in fields");
  pass("guest checkout → OTP login → returns to /checkout with the cart intact");

  // ---------- Checkout ----------
  await c.hydrated('input[autocomplete="name"]');
  await c.typeInto('input[autocomplete="name"]', "Asha Test");
  await c.typeInto('input[placeholder="e.g. TS 02 AB 1234"]', "ts 02 ab 1234");
  await c.typeInto('input[placeholder="e.g. White hatchback"]', "White hatchback");
  await c.typeInto('input[placeholder="e.g. less spicy, no onion"]', "Less spicy please");
  const onlineConfigured = (await (await fetch((process.env.API_URL ?? "http://localhost:8080") + "/api/v1/public/ordering")).json()).data.paymentMethods.find((m) => m.code === "ONLINE").available;
  // Checkout loads its payment options from the API after the form appears (about 200 ms); until then "Pay online"
  // is disabled. Wait (condition-based, up to 15 s) for the option to reach the state the API reports, then assert.
  const onlineOption = `[...document.querySelectorAll('input[name=payment]')].find(i => i.value === 'ONLINE')`;
  await customer.waitFor(`(() => { const i = ${onlineOption}; return !!i && i.getClientRects().length > 0 && i.disabled === ${!onlineConfigured}; })()`, "Pay online option to match the API configuration", 15000)
    .catch(() => {});
  const onlineDisabled = await customer.eval(`${onlineOption}.disabled`);
  if (onlineDisabled === onlineConfigured) throw new Error("Pay online must be selectable exactly when the API has online payments configured");
  await customer.waitFor(has("Place Order · ₹851"), "place order total");
  await c.shot("03-checkout-desktop", true);
  await customer.viewport(390, 844);
  await sleep(600);
  await c.shot("04-checkout-mobile", true);
  await customer.viewport(1440, 900);
  await sleep(300);
  await c.mustClick("button", "Place Order");
  await customer.waitFor(`/^\\/orders\\/\\d+$/.test(location.pathname)`, "order tracking page", 20000);
  const orderNumber = Number(await customer.eval("location.pathname.split('/').pop()"));
  await customer.waitFor(all(has("Order placed!"), `!!document.querySelector('[data-testid=pickup-code]')`), "tracking with pickup code");
  const code = (await customer.eval(`document.querySelector('[data-testid=pickup-code]').innerText`)).trim();
  if (!/^\d{6}$/.test(code)) throw new Error("Pickup code is not 6 digits: " + code);
  const storage = await customer.eval(`JSON.stringify({ l: Object.keys(localStorage), cart: localStorage.getItem('cg-cart') })`);
  if (JSON.parse(storage).cart) throw new Error("Cart should be empty after placing the order: " + storage);
  const db = psql(`SELECT o.status || '|' || o.payment_status || '|' || o.total_amount || '|' || p.vehicle_number || '|' || p.vehicle_type || '|' || o.kitchen_note FROM orders o JOIN pickup_details p ON p.order_id = o.id WHERE o.order_number = ${orderNumber}`).trim();
  if (db !== "PLACED|UNPAID|851.00|TS 02 AB 1234|CAR|Less spicy please") throw new Error("Unexpected order row: " + db);
  await c.shot("05-tracking-placed-desktop", true);
  pass(`checkout: order #${orderNumber} placed (drive-in, pay at pickup, ₹851.00 server total, vehicle normalised); pickup code shown; cart cleared`);

  // ---------- Staff: kitchen board ----------
  staff = await launch(9338);
  const s = helpers(staff);
  await staff.viewport(1440, 900);
  const staffLogin = async (email) => {
    await staff.go(BASE + "/admin/login", 2500);
    await s.hydrated("#email");
    await s.typeInto("#email", email);
    await s.typeInto("#password", E2E_STAFF_PASSWORD);
    await s.mustClick("button", "Sign in");
    await staff.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "staff signed in");
  };
  await staffLogin(E2E_MANAGER);
  await staff.go(BASE + "/admin/orders", 2500);
  const card = `[data-testid="order-card-${orderNumber}"]`;
  await staff.waitFor(`!!document.querySelector('${card}') && document.querySelector('${card}').closest('section').innerText.startsWith('New')`, "order in New column");
  await s.shot("06-admin-board-new");
  const cardButton = async (label) => {
    await staff.waitFor(`!![...(document.querySelector('${card}')?.querySelectorAll('button') ?? [])].find(b => b.innerText.trim().startsWith(${JSON.stringify(label)}) && !b.disabled)`, `card button ${label}`);
    await staff.eval(`[...document.querySelector('${card}').querySelectorAll('button')].find(b => b.innerText.trim().startsWith(${JSON.stringify(label)})).click()`);
  };
  await cardButton("Accept");
  await staff.waitFor(`document.querySelector('${card}')?.closest('section').innerText.startsWith('Preparing')`, "moved to Preparing");
  await cardButton("Start preparing");
  await cardButton("Mark ready");
  await staff.waitFor(`document.querySelector('${card}')?.closest('section').innerText.startsWith('Ready')`, "moved to Ready");
  pass("kitchen board: Accept → Start preparing → Mark ready (manager)");

  // ---------- Customer sees it live and taps "I've arrived" ----------
  await customer.waitFor(has("Your order is ready!"), "customer page updates to ready (WebSocket / polling)", 30000);
  await c.mustClick("button", "I've arrived");
  await customer.waitFor(has("Arrival noted"), "arrival recorded");
  await c.shot("07-tracking-ready-desktop", true);
  await customer.viewport(390, 844);
  await sleep(600);
  await c.shot("08-tracking-ready-mobile", true);
  await customer.viewport(1440, 900);
  pass("customer tracking updated live to 'Ready'; drive-in 'I've arrived' recorded");

  // ---------- Counter: cash then handover with the pickup code ----------
  await staff.waitFor(`document.querySelector('${card}')?.innerText.includes('Customer arrived')`, "arrival on the board", 30000);
  await s.shot("09-admin-board-ready");
  await staff.viewport(390, 844);
  await sleep(600);
  await s.shot("09b-admin-board-ready-mobile", true);
  await staff.viewport(1440, 900);
  await sleep(400);
  await cardButton("Collect");
  await staff.waitFor(`!!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').innerText.includes('Collect payment')`, "collect dialog");
  await staff.eval(`[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText.trim().startsWith('Record')).click()`);
  await staff.waitFor(has("recorded for order"), "cash recorded");
  await cardButton("Handed over");
  await staff.waitFor(`!!document.querySelector('dialog[open] input[inputmode=numeric]')`, "handover dialog");
  const wrong = code === "000000" ? "111111" : "000000";
  await s.typeInto("dialog[open] input[inputmode=numeric]", wrong);
  await staff.eval(`[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText.includes('Verify')).click()`);
  await staff.waitFor(has("That pickup code is not correct."), "wrong code refused");
  await s.shot("10-admin-handover-wrong-code");
  await s.typeInto("dialog[open] input[inputmode=numeric]", code);
  await staff.eval(`[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText.includes('Verify')).click()`);
  await staff.waitFor(has(`Order #${orderNumber} handed over.`), "handed over");
  await staff.waitFor(`document.querySelector('${card}')?.closest('section').innerText.startsWith('Picked up')`, "moved to Picked up");
  const paid = psql(`SELECT o.status || '|' || o.payment_status || '|' || p.method || '|' || p.status || '|' || (p.collected_by_user_id IS NOT NULL) || '|' || (pd.handed_over_by_user_id IS NOT NULL) || '|' || pd.handover_failed_attempts FROM orders o JOIN payments p ON p.order_id = o.id JOIN pickup_details pd ON pd.order_id = o.id WHERE o.order_number = ${orderNumber}`).trim();
  if (paid !== "COMPLETED|PAID|CASH|CAPTURED|true|true|1") throw new Error("Unexpected completion state: " + paid);
  await s.shot("11-admin-board-picked-up");
  pass("counter: cash ₹851 recorded (collector saved); wrong pickup code refused and counted; correct code completes the order");

  await customer.waitFor(has("Enjoy your meal!"), "customer sees completion", 30000);
  const codeGone = await customer.eval(`!document.querySelector('[data-testid=pickup-code]')`);
  if (!codeGone) throw new Error("Pickup code should disappear once used");
  await c.shot("12-tracking-completed-desktop", true);
  await customer.go(BASE + "/account/orders", 2500);
  await customer.waitFor(all(has(`Order #${orderNumber}`), has("Paid at pickup")), "order history");
  pass("customer sees 'Picked up' (code no longer shown); order history lists it as paid at pickup");

  // ---------- Second order: kitchen permissions and customer cancel ----------
  await customer.go(BASE + "/menu/item/e2e-test-lassi", 2500);
  await c.hydrated("button[aria-label^=Increase]");
  await c.mustClick("button", "Add to Cart");
  await customer.waitFor(has("added to your cart"), "added");
  await customer.go(BASE + "/checkout", 3000);
  await customer.waitFor(has("Place Order · ₹80"), "checkout ₹80");
  await customer.eval(`[...document.querySelectorAll('input[name=pickup-method]')].find(i => i.value === 'SELF_PICKUP').click()`);
  await sleep(300);
  await c.mustClick("button", "Place Order");
  await customer.waitFor(`/^\\/orders\\/\\d+$/.test(location.pathname) && location.pathname !== '/orders/${orderNumber}'`, "second order", 20000);
  const second = Number(await customer.eval("location.pathname.split('/').pop()"));

  await staff.go(BASE + "/admin/login", 1500);
  await staff.eval(`fetch('${process.env.API_URL ?? "http://localhost:8080"}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } })`);
  await staffLogin(E2E_KITCHEN);
  await staff.go(BASE + "/admin/orders", 2500);
  const card2 = `[data-testid="order-card-${second}"]`;
  await staff.waitFor(`!!document.querySelector('${card2}')`, "second order on kitchen board");
  const kitchenView = await staff.eval(`({ buttons: [...document.querySelector('${card2}').querySelectorAll('button')].map(b => b.innerText.trim()), pause: document.body.innerText.includes('Pause new orders') })`);
  if (kitchenView.buttons.some((b) => b.startsWith("Reject")) || !kitchenView.buttons.some((b) => b.startsWith("Accept")) || kitchenView.pause) {
    throw new Error("Kitchen staff permissions not reflected: " + JSON.stringify(kitchenView));
  }
  await s.shot("13-admin-board-kitchen-staff");
  pass("kitchen staff: Accept offered; no Reject and no Pause (permissions)");

  await customer.waitFor(has("Cancel order"), "cancel offered");
  await c.mustClick("button", "Cancel order");
  await customer.waitFor(`!!document.querySelector('dialog[open]')`, "cancel confirm");
  await customer.eval(`[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText.trim() === 'Cancel order').click()`);
  await customer.waitFor(has("Order cancelled"), "cancelled");
  await staff.waitFor(`!document.querySelector('${card2}')`, "cancelled order leaves the live columns", 30000);
  pass(`customer cancelled order #${second} before the kitchen accepted it; it left the kitchen board`);

  // ---------- Empty cart page ----------
  await customer.go(BASE + "/cart", 2500);
  await customer.waitFor(has("Your cart is empty"), "empty cart");
  await c.shot("14-cart-empty");
  pass("empty cart state");

  const errs = [...new Set([...customer.errors, ...staff.errors])].filter((e) => !/WebSocket|favicon|ERR_CONNECTION_REFUSED/.test(e));
  if (errs.length) console.log("BROWSER ERRORS:\n" + errs.slice(0, 10).join("\n"));
} catch (e) {
  console.error("FAIL " + e.message);
  try { if (customer) writeFileSync(join(outDir, "failure-customer.png"), await customer.screenshot(true)); } catch {}
  try { if (staff) writeFileSync(join(outDir, "failure-staff.png"), await staff.screenshot(true)); } catch {}
  process.exitCode = 1;
} finally {
  await customer?.close();
  await staff?.close();
  cleanupStaff();
  cleanupMenu();
  if (before !== undefined) restoreOrdering(before);
  console.log("cleaned up E2E orders, staff and dishes; online ordering restored to " + (before ? "on" : "off"));
}
console.log(process.exitCode ? `${results.length} checks passed before the failure` : `${results.length} checks passed; screenshots in ${outDir}`);
