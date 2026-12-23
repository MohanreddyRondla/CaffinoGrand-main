// Phase 9 online payments in real browsers against a local fake Razorpay (no internet, no real keys,
// no money): checkout "Pay online" → Razorpay Checkout (fake) → failed attempt → retry → paid and placed
// (confirmed by the API with "Razorpay", webhooks delivered) → owner/manager Payments page → partial
// refund with a reason → customer sees the refund → kitchen staff have no Payments access → party hall
// advance paid online (still awaits staff confirmation) → balance offered once confirmed.
//
// Requires: web on :3000; API on :8080 started with the fake Razorpay settings (docs/PAYMENTS.md §8):
//   RAZORPAY_KEY_ID=rzp_test_E2EFAKEKEY00001  RAZORPAY_KEY_SECRET=e2e-fake-key-secret-not-real-0001
//   RAZORPAY_WEBHOOK_SECRET=e2e-fake-webhook-secret-not-real-0001  RAZORPAY_API_BASE_URL=http://127.0.0.1:4010
// This script starts the fake on 127.0.0.1:4010. Temporary "E2E" dishes, staff, hall setup, orders,
// payments, refunds and webhook rows are removed afterwards.
//
// Usage: node e2e/payments.mjs <api-log-path> [screenshot-dir]
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { fakeCheckoutScript, FAKE_KEY_ID, FAKE_KEY_SECRET, FAKE_WEBHOOK_SECRET, startFakeRazorpay } from "./fake-razorpay.mjs";
import {
  cleanupMenu, cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, hallCleanup, openOrdering, psql, restoreHallSetup,
  restoreOrdering, seedHallSetup, seedMenu, seedStaff,
} from "./fixtures.mjs";

const [apiLog, outDir = mkdtempSync(join(tmpdir(), "cg-pay-"))] = process.argv.slice(2);
if (!apiLog) throw new Error("Usage: node e2e/payments.mjs <api-log-path> [screenshot-dir]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const PHONE = "94" + String(Date.now()).slice(-8);
const PHONE_E164 = "+91" + PHONE.slice(-10);
const startedAt = new Date().toISOString();

const results = [];
const pass = (s) => { results.push(s); console.log("PASS " + s); };
const has = (s) => `document.body.innerText.includes(${JSON.stringify(s)})`;
const all = (...exprs) => exprs.map((e) => `(${e})`).join(" && ");
const xsrf = `decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '')`;
const apiPost = (path, body) => `fetch('${API}${path}', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': ${xsrf} }, body: JSON.stringify(${JSON.stringify(body)}) }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }))`;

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
  };
}

/** Serves the fake Checkout in place of https://checkout.razorpay.com/v1/checkout.js for this browser. */
/**
 * Serves the fake Checkout in place of https://checkout.razorpay.com/v1/checkout.js and forwards the fake
 * Checkout's "customer pays" calls (https://api.razorpay.com/__e2e/…) to the local fake. Both are Razorpay
 * hosts, so the site's Content-Security-Policy stays fully enforced during the test.
 */
async function interceptCheckout(page, fakeUrl) {
  const script = Buffer.from(fakeCheckoutScript(fakeUrl)).toString("base64");
  const cors = [{ name: "Access-Control-Allow-Origin", value: "*" }];
  page.on("Fetch.requestPaused", async (p) => {
    try {
      if (p.request.url.startsWith("https://api.razorpay.com/__e2e/")) {
        const path = p.request.url.slice("https://api.razorpay.com/__e2e".length).replace("/checkout/", "/__checkout/");
        const r = await fetch(fakeUrl + path, { method: p.request.method, body: p.request.postData, headers: { "Content-Type": "application/json" } });
        await page.send("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: r.status,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }, ...cors], body: Buffer.from(await r.text()).toString("base64") });
      } else {
        await page.send("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, body: script,
          responseHeaders: [{ name: "Content-Type", value: "application/javascript" }, ...cors] });
      }
    } catch { /* page closed */ }
  });
  await page.send("Fetch.enable", { patterns: [{ urlPattern: "https://checkout.razorpay.com/*" }, { urlPattern: "https://api.razorpay.com/__e2e/*" }] });
}

/** Browser log entries (CSP violations are reported here, not on the console). */
async function watchLog(page) {
  page.on("Log.entryAdded", (e) => page.errors.push(e.entry.text));
  await page.send("Log.enable");
}

/** Content-Security-Policy violations reported by the browser (must stay empty). */
const cspViolations = (page) => page.errors.filter((e) => /Content Security Policy|Refused to (load|connect|frame|execute)/i.test(e ?? ""));

let customer, staff, fake, before, hallBefore;
try {
  fake = await startFakeRazorpay({ port: 4010, webhookUrl: `${API}/api/v1/webhooks/razorpay` });
  const options = await (await fetch(`${API}/api/v1/public/ordering`)).json();
  const online = options.data.paymentMethods.find((m) => m.code === "ONLINE");
  seedMenu();
  seedStaff();
  before = openOrdering();
  const ready = await (await fetch(`${API}/api/v1/public/ordering`)).json();
  const onlineNow = ready.data.paymentMethods.find((m) => m.code === "ONLINE");
  if (!onlineNow?.available || !onlineNow.note?.includes("Test mode")) {
    throw new Error("The API is not running with the fake Razorpay Test Mode settings (see the header of this file). Online option: " + JSON.stringify(online));
  }
  hallBefore = seedHallSetup();
  pass("fake Razorpay on :4010; API in Razorpay Test Mode against it; E2E dishes, staff and hall setup seeded");

  customer = await launch(9341);
  await interceptCheckout(customer, fake.url);
  await watchLog(customer);
  const c = helpers(customer);
  await customer.viewport(1440, 900);

  // ---------- cart → login → checkout with Pay online ----------
  await customer.go(BASE + "/menu", 2500);
  await customer.waitFor(`[...document.querySelectorAll('article')].some(a => a.innerText.includes('E2E Test Lassi') && !!a.querySelector('button[aria-label^="Add to Cart"]'))`, "menu");
  await customer.eval(`[...document.querySelectorAll('article')].find(a => a.innerText.includes('E2E Test Lassi')).querySelector('button').click()`);
  await customer.waitFor(`!!document.querySelector('a[aria-label="Cart, 1 item"]')`, "cart count");
  await customer.go(BASE + "/cart", 2500);
  await c.hydrated("button");
  await customer.waitFor(`[...document.querySelectorAll("button")].some(b => b.textContent.trim().startsWith("Proceed to Checkout") && !b.disabled && b.getClientRects().length)`, "cart ready", 20000);
  await c.mustClick("button", "Proceed to Checkout");
  await customer.waitFor(`location.pathname === '/login'`, "login");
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
  await customer.waitFor(`location.pathname === '/checkout'`, "checkout");
  await c.hydrated('input[autocomplete="name"]');
  await c.typeInto('input[autocomplete="name"]', "Asha Test");
  await customer.waitFor(`!![...document.querySelectorAll('input[name=payment]')].find(i => i.value === 'ONLINE' && !i.disabled)`, "Pay online enabled");
  await customer.eval(`[...document.querySelectorAll('input[name=payment]')].find(i => i.value === 'ONLINE').click()`);
  await customer.waitFor(all(has("Test mode"), has("Place Order · ₹80")), "online selected, test mode shown");
  await c.shot("01-checkout-pay-online-desktop", true);
  pass("checkout: 'Pay online' is available in Razorpay Test Mode and labelled as such");

  await c.mustClick("button", "Place Order");
  await customer.waitFor(`/^\\/orders\\/\\d+$/.test(location.pathname)`, "tracking page", 20000);
  const orderNumber = Number(await customer.eval("location.pathname.split('/').pop()"));
  await customer.waitFor(`!!document.getElementById('fake-razorpay')`, "Checkout opened automatically", 20000);
  const opts = JSON.parse(await customer.eval("JSON.stringify(window.__lastCheckoutOptions)"));
  if (opts.key !== FAKE_KEY_ID || opts.amount !== 8000 || opts.name !== "Caffino Grand" || !String(opts.order_id).startsWith("order_E2E")) {
    throw new Error("Unexpected Checkout options: " + JSON.stringify(opts));
  }
  const optsText = JSON.stringify(opts);
  if (optsText.includes(FAKE_KEY_SECRET) || optsText.includes(FAKE_WEBHOOK_SECRET)) throw new Error("A secret reached the browser");
  if (!opts.config.display.hide.some((h) => h.method === "wallet")) throw new Error("Wallets should be hidden by default");
  const pending = psql(`SELECT o.status || '|' || o.payment_status || '|' || p.status FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.order_number = ${orderNumber}`).trim();
  if (pending !== "PENDING_PAYMENT|UNPAID|CREATED") throw new Error("Unexpected pending state: " + pending);
  await c.shot("02-razorpay-checkout-test-stand-in");
  pass(`order #${orderNumber} waits for payment (kitchen cannot see it); Checkout opened with the public test key, ₹80 in paise, business name; no secret in the browser`);

  // ---------- failed attempt, then retry ----------
  await customer.eval(`document.querySelector('#fake-razorpay [data-act=fail]').click()`);
  await customer.waitFor(`document.querySelector('#fake-razorpay [data-msg]')?.textContent.includes('declined')`, "failure shown in Checkout");
  await customer.eval(`document.querySelector('#fake-razorpay [data-act=close]').click()`);
  await customer.waitFor(all(has("No money was taken"), has("Try payment again")), "failure explained with retry", 15000);
  await c.shot("03-tracking-payment-failed-retry", true);
  pass("a failed attempt is explained ('No money was taken') and a retry is offered");

  await c.mustClick("button", "Try payment again");
  await customer.waitFor(`!!document.getElementById('fake-razorpay')`, "Checkout reopened");
  const sameOrder = JSON.parse(await customer.eval("JSON.stringify(window.__lastCheckoutOptions)")).order_id === opts.order_id;
  if (!sameOrder) throw new Error("A retry must reuse the same Razorpay order");
  await customer.eval(`document.querySelector('#fake-razorpay [data-act=pay]').click()`);
  await customer.waitFor(all(has("Order placed!"), `!!document.querySelector('[data-testid=pickup-code]')`, has("paid online by UPI")), "paid and placed", 20000);
  for (let i = 0; i < 40; i++) {
    if (psql(`SELECT count(*) FROM payment_webhook_events WHERE status = 'PROCESSED' AND payload::text LIKE '%${opts.order_id}%'`).trim() === "2") break;
    await sleep(250);
  }
  const db = psql(`SELECT o.status || '|' || o.payment_status || '|' || p.status || '|' ||
      (SELECT string_agg(t.type || ':' || t.source, ',' ORDER BY t.occurred_at) FROM payment_transactions t WHERE t.payment_id = p.id) || '|' ||
      (SELECT count(*) FROM payment_webhook_events w WHERE w.status = 'PROCESSED' AND w.payload::text LIKE '%' || p.razorpay_order_id || '%')
      FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.order_number = ${orderNumber}`).trim();
  if (!db.startsWith("PLACED|PAID|CAPTURED|") || !db.includes("CAPTURE:CHECKOUT_CALLBACK") || !db.endsWith("|2")) throw new Error("Unexpected paid state: " + db);
  if (psql(`SELECT count(*) FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = ${orderNumber}`).trim() !== "1") throw new Error("Exactly one payment attempt row expected");
  await c.shot("04-tracking-paid-desktop", true);
  await customer.viewport(390, 844);
  await sleep(600);
  await c.shot("05-tracking-paid-mobile", true);
  await customer.viewport(1440, 900);
  pass(`retry reuses the same Razorpay order; payment confirmed with Razorpay → order PLACED and PAID; failed + captured webhooks processed (${db})`);

  // ---------- staff: Payments page, refund ----------
  staff = await launch(9342);
  await watchLog(staff);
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
  await staff.go(BASE + "/admin/payments", 2500);
  await staff.waitFor(all(has(`Order #${orderNumber}`), has("Razorpay Test Mode"), `!!document.querySelector('nav a[href="/admin/payments"]')`), "payments list");
  await s.shot("06-admin-payments-list", true);
  await s.mustClick("button", `Order #${orderNumber}`);
  await staff.waitFor(all(`!!document.querySelector('[data-testid=payment-panel]')`, has("Payment trail"), has("Checkout (confirmed with Razorpay)"), `!document.body.innerText.includes("Loading payment")`), "payment panel");
  await sleep(400);
  if (await staff.eval(`document.body.innerText.includes("Loading payment")`)) throw new Error("Payment panel still loading before the screenshot");
  await s.shot("07-admin-payment-detail");
  await s.mustClick("button", "Refund");
  await staff.waitFor(has("Refund payment"), "refund dialog");
  await s.hydrated("textarea");
  await staff.eval(`(() => { const i = [...document.querySelectorAll('dialog input')].find(x => x.inputMode === 'decimal'); i.focus(); i.select(); })()`);
  await staff.send("Input.insertText", { text: "30" });
  await s.typeInto("dialog textarea", "E2E partial refund – one item missing");
  await s.shot("08-admin-refund-dialog");
  await s.mustClick("dialog button", "Refund ₹30");
  await staff.waitFor(all(`!document.querySelector("dialog[open]")`, has("Part refunded"), has("Staff refund")), "partial refund processed", 20000);
  await sleep(400);
  if (await staff.eval(`document.body.innerText.includes("Loading payment")`)) throw new Error("Payment panel reloaded after the refund");
  await s.shot("09-admin-payment-refunded");
  const refund = psql(`SELECT r.status || '|' || r.amount || '|' || r.source || '|' || (r.initiated_by_user_id IS NOT NULL) || '|' || p.status || '|' || o.payment_status
      FROM refunds r JOIN payments p ON p.id = r.payment_id JOIN orders o ON o.id = p.order_id WHERE o.order_number = ${orderNumber}`).trim();
  if (refund !== "PROCESSED|30.00|STAFF|true|PARTIALLY_REFUNDED|PARTIALLY_REFUNDED") throw new Error("Unexpected refund: " + refund);
  if (Object.keys(Object.fromEntries(fake.refunds)).length !== 1) throw new Error("Exactly one refund should reach Razorpay");
  const audit = psql(`SELECT count(*) FROM audit_logs WHERE action = 'payment.refund_requested' AND after_state->>'orderNumber' = '${orderNumber}' AND after_state->>'reason' LIKE 'E2E partial refund%'`).trim();
  if (audit !== "1") throw new Error("Refund not audited");
  await staff.viewport(390, 844);
  await staff.go(BASE + "/admin/payments", 2500);
  await staff.waitFor(all(has(`Order #${orderNumber}`), has("Part refunded")), "payments list on mobile");
  const overflow = await staff.eval("document.documentElement.scrollWidth - window.innerWidth");
  if (overflow > 0) throw new Error("Payments page scrolls sideways on mobile: " + overflow + "px");
  await s.shot("09b-admin-payments-mobile", true);
  await staff.viewport(1440, 900);
  pass("manager: Payments page (Test Mode badge, trail) → partial refund ₹30 with a reason → processed once at Razorpay, audited; fits a 390 px phone");

  await customer.go(BASE + `/orders/${orderNumber}`, 2500);
  await customer.waitFor(all(has("Partly refunded"), has("₹30")), "customer sees the refund");
  await c.shot("10-tracking-refund-customer", true);
  pass("customer tracking shows the refund (amount and status)");

  await s.mustClick("button", "Check now");
  await staff.waitFor(has("Last check"), "reconciliation ran");
  await s.shot("11-admin-reconciliation", true);
  pass("manager can run reconciliation on demand; summary shown");

  // ---------- kitchen staff: no access ----------
  await staff.eval(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': ${xsrf} } })`);
  await staffLogin(E2E_KITCHEN);
  const kitchenApi = await staff.eval(`fetch('${API}/api/v1/admin/payments', { credentials: 'include' }).then(r => r.status)`);
  const kitchenNav = await staff.eval(`!!document.querySelector('a[href="/admin/payments"]')`);
  if (kitchenApi !== 403 || kitchenNav) throw new Error(`Kitchen staff must not reach payments (API ${kitchenApi}, nav ${kitchenNav})`);
  await staff.eval(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': ${xsrf} } })`);
  pass("kitchen staff: no Payments menu item, API answers 403");

  // ---------- party hall: advance online, staff confirm, balance offered ----------
  const day = new Date(Date.now() + 10 * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const startsAt = new Date(`${day}T19:00:00+05:30`).toISOString();
  await customer.go(BASE + "/party-hall", 1500);
  const created = await customer.eval(apiPost("/api/v1/customers/me/party-hall/enquiries", { eventType: "BIRTHDAY", startsAt, guestCount: 40, contactName: "Asha Test" }));
  if (created.status !== 201) throw new Error("Enquiry not created: " + JSON.stringify(created));
  const n = created.body.data.enquiryNumber;
  await staffLogin(E2E_MANAGER);
  const quoted = await staff.eval(apiPost(`/api/v1/admin/party-hall/enquiries/${n}/quote`, { quotedAmount: 40000, advanceRequiredAmount: 10000, note: "E2E quotation" }));
  if (quoted.status !== 200) throw new Error("Quote failed: " + JSON.stringify(quoted));

  await customer.go(BASE + `/party-hall/enquiries/${n}`, 2500);
  await customer.waitFor(all(has("Pay advance ₹10,000"), has("Our team confirms your booking once the full advance is received")), "advance offered online");
  await c.shot("12-hall-pay-advance-desktop", true);
  await customer.viewport(390, 844);
  await sleep(600);
  await c.shot("13-hall-pay-advance-mobile", true);
  await customer.viewport(1440, 900);
  await c.mustClick("button", "Pay advance");
  await customer.waitFor(`!!document.getElementById('fake-razorpay')`, "hall Checkout");
  // Stale amount: while the customer's Checkout for ₹10,000 is open, staff record ₹4,000 cash.
  const panelLive = await staff.eval(`fetch('${API}/api/v1/admin/party-hall/enquiries/${n}', { credentials: 'include' }).then(r => r.json()).then(j => j.data.onlineInProgress)`);
  if (!panelLive || panelLive.amount !== "10000.00") throw new Error("Staff should see the online payment in progress: " + JSON.stringify(panelLive));
  const cash = await staff.eval(apiPost(`/api/v1/admin/party-hall/enquiries/${n}/payments`, { kind: "ADVANCE", method: "CASH", amount: 4000 }));
  if (cash.status !== 200) throw new Error("Cash not recorded: " + JSON.stringify(cash));
  await customer.waitFor(all(`!document.getElementById('fake-razorpay')`, `window.__checkoutClosedByPage === true`, has("The amount due has changed to ₹6,000"), has("nothing was charged")), "stale Checkout closed", 20000);
  await c.shot("14a-hall-stale-checkout-closed", true);
  if (psql(`SELECT count(*) FROM payments p JOIN party_hall_bookings b ON b.id = p.party_hall_booking_id WHERE b.enquiry_number = ${n} AND p.status IN ('CREATED','FAILED')`).trim() !== "0") {
    throw new Error("The ₹10,000 online order should have been closed");
  }
  pass("stale amount: staff saw the customer paying online, recorded ₹4,000 cash → the open ₹10,000 Checkout closed itself, nothing charged, new amount ₹6,000 shown");
  await customer.waitFor(has("Pay advance ₹6,000"), "new amount offered");
  await c.mustClick("button", "Pay advance");
  await customer.waitFor(`!!document.getElementById('fake-razorpay')`, "hall Checkout for ₹6,000");
  const opts6 = JSON.parse(await customer.eval("JSON.stringify(window.__lastCheckoutOptions)"));
  if (opts6.amount !== 600000) throw new Error("Checkout should charge ₹6,000, got " + opts6.amount);
  await customer.eval(`document.querySelector('#fake-razorpay [data-act=pay]').click()`);
  await customer.waitFor(all(has("Advance · Online"), `!document.body.innerText.includes('Pay advance ₹')`), "advance recorded", 20000);
  const hall = psql(`SELECT status || '|' || advance_paid_amount FROM party_hall_bookings WHERE enquiry_number = ${n}`).trim();
  if (hall !== "QUOTED|10000.00") throw new Error("Advance should be recorded without confirming: " + hall);
  await c.shot("14-hall-advance-paid", true);
  pass(`party hall enquiry #${n}: remaining advance ₹6,000 paid online and recorded (₹10,000 in total); booking still awaits staff confirmation`);

  const confirmed = await staff.eval(apiPost(`/api/v1/admin/party-hall/enquiries/${n}/confirm`, {}));
  if (confirmed.status !== 200) throw new Error("Confirm failed: " + JSON.stringify(confirmed));
  await customer.go(BASE + `/party-hall/enquiries/${n}`, 2500);
  await customer.waitFor(all(has("Your event is booked!"), has("Pay balance ₹30,000")), "balance offered");
  await c.shot("15-hall-pay-balance", true);
  await staff.go(BASE + "/admin/party-hall", 2500);
  await s.mustClick("button", "Open");
  await staff.waitFor(all(has("Online (Razorpay)"), `!!document.querySelector('a[href^="/admin/payments?payment="]')`), "staff panel links online payment");
  await s.shot("16-admin-hall-online-payment", true);
  pass("after staff confirm, the balance ₹30,000 is offered online; staff see the online payment with a link to Payments (no Void)");

  const csp = [...cspViolations(customer), ...cspViolations(staff)];
  if (csp.length) throw new Error("Content-Security-Policy violations: " + csp.slice(0, 10).join(" | "));
  const headers = await (await fetch(BASE + "/menu")).headers.get("content-security-policy");
  const adminHeaders = await (await fetch(BASE + "/admin/payments")).headers.get("content-security-policy");
  if (!headers?.includes("https://checkout.razorpay.com") || adminHeaders?.includes("razorpay")) throw new Error("Unexpected CSP headers");
  pass("Content-Security-Policy enforced on every page of the run with no violations (customer pages allow Razorpay; admin pages do not)");
  const errs = [...customer.errors, ...staff.errors].filter((e) => !/Failed to load resource|favicon/.test(e ?? ""));
  if (errs.length) console.log("BROWSER ERRORS:\n" + errs.slice(0, 10).join("\n"));
} catch (e) {
  console.error("FAIL " + e.message);
  try { if (customer) writeFileSync(join(outDir, "failure-customer.png"), await customer.screenshot(true)); } catch {}
  try { if (staff) writeFileSync(join(outDir, "failure-staff.png"), await staff.screenshot(true)); } catch {}
  process.exitCode = 1;
} finally {
  await customer?.close();
  await staff?.close();
  try {
    if (hallBefore) restoreHallSetup(hallBefore, [PHONE_E164]); else hallCleanup([PHONE_E164]);
    psql(`DELETE FROM payment_webhook_events WHERE payload::text LIKE '%\\_E2E%'; DELETE FROM payment_reconciliation_reports WHERE created_at >= '${startedAt}';`);
    cleanupStaff();
    cleanupMenu();
    if (before !== undefined) restoreOrdering(before);
  } catch (e) {
    console.error("CLEANUP FAILED " + e.message);
    process.exitCode = 1;
  }
  await fake?.close();
  console.log("cleaned up E2E orders, payments, refunds, webhooks, staff, dishes and hall setup");
}
console.log(process.exitCode ? `${results.length} checks passed before the failure` : `${results.length} checks passed; screenshots in ${outDir}`);
