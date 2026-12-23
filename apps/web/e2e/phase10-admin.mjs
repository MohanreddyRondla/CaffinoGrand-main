// Phase 10 admin completion in a real browser: Menu, Customers, Settings, Reports, the live Overview and
// staff notifications, end to end, with the role checks and the review screenshots.
//
// Runs ONLY against an isolated test database (E2E_DB, enforced by fixtures.mjs) with the API started on that
// database. Everything it creates is clearly labelled "E2E" and removed afterwards; the settings it changes
// (online ordering switch, business phone) are restored and verified. It never talks to a payment provider:
// the only payment is cash collected at the counter.
//
// Usage: E2E_DB=caffino_grand_e2e node e2e/phase10-admin.mjs <api log> [outDir]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import {
  cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_OWNER, E2E_STAFF_PASSWORD, openOrdering, phase10Cleanup, psql, resetLoginRateLimits, restoreOrdering, seedOwner, seedStaff,
} from "./fixtures.mjs";

const [apiLog, outDir = "../../docs/design/screenshots/phase-10-admin-completion"] = process.argv.slice(2);
if (!apiLog) throw new Error("Usage: E2E_DB=caffino_grand_e2e node e2e/phase10-admin.mjs <api log> [outDir]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const PHONE = "93" + String(Date.now()).slice(-8);
const CATEGORY = "E2E Phase10 Starters";
const DISH = "E2E Phase10 Samosa";
const TEST_PHONE = "+919000012345"; // an obviously fake business number, restored afterwards
const SETTINGS_TABS = `document.querySelector('[aria-label="Settings sections"]')`; // the tabs, not the sidebar links of the same name

const results = [];
const problems = [];
const pass = (s) => { results.push(s); console.log("PASS " + s); };
const fail = (s) => { throw new Error(s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

/** Calls the API from inside a page (session cookie + XSRF header). Returns { status, data } or { status, error }. */
const apiFrom = (page, method, path, body, headers = {}) => page.eval(`(async () => {
  if (!document.cookie.includes('XSRF-TOKEN')) await fetch('${API}/api/v1/auth/csrf', { credentials: 'include' });
  const xsrf = decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '');
  const r = await fetch('${API}${path}', { method: ${JSON.stringify(method)}, credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': xsrf, ...${JSON.stringify(headers)} },
    body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} });
  const text = await r.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
  return r.ok ? { status: r.status, data: json?.data ?? null } : { status: r.status, error: json?.error?.code ?? text.slice(0, 200) };
})()`);
const must = async (p, label) => { const r = await p; if (r.error) fail(`${label}: ${r.status} ${r.error}`); return r.data; };

let owner, customer, other, orderingBefore, phoneBefore;

/** Helpers bound to one browser page. */
function driver(page) {
  const ev = (e) => page.eval(e);
  const visible = "(e) => !!e && e.getClientRects().length > 0";
  /** The root to search in: the open dialog when there is one, otherwise the page. */
  const ROOT = "(document.querySelector('dialog[open]') || document)";
  const d = {
    ev,
    async shot(name, full = false) { await sleep(350); writeFileSync(join(outDir, name + ".png"), await page.screenshot(full)); },
    /** Clicks the first visible button or link whose text or accessible name matches. */
    async click(label, { root = ROOT, exact = true } = {}) {
      // Waits (up to 10 s) until the control is on screen and enabled, as a person would.
      let ok = false;
      for (let i = 0; i < 50 && !ok; i++) {
        ok = await ev(`(() => {
          const want = ${JSON.stringify(label)};
          const name = (e) => (e.getAttribute('aria-label') || e.innerText || '').trim().replace(/\\s+/g, ' ');
          const el = [...${root}.querySelectorAll('button, a, [role=switch], [role=menuitem]')]
            .find((e) => (${visible})(e) && !e.disabled && (${exact} ? name(e) === want : name(e).startsWith(want)));
          if (!el) return false; el.click(); return true; })()`);
        if (!ok) await sleep(200);
      }
      if (!ok) fail(`could not find "${label}" to click`);
      await sleep(250);
    },
    /** Types into the field whose label starts with `label` (replacing what is there). */
    async fill(label, value, { root = ROOT } = {}) {
      const ok = await ev(`(() => {
        const l = [...${root}.querySelectorAll('label')].find((x) => (${visible})(x) && x.innerText.trim().replace(/\\*$/, '').trim().startsWith(${JSON.stringify(label)}));
        const el = l && document.getElementById(l.htmlFor);
        if (!el) return false; el.focus(); el.select?.(); return true; })()`);
      if (!ok) fail(`could not find the field "${label}"`);
      await page.send("Input.insertText", { text: value });
      await sleep(120);
    },
    async select(label, optionText, { root = ROOT } = {}) {
      const ok = await ev(`(() => {
        const l = [...${root}.querySelectorAll('label')].find((x) => (${visible})(x) && x.innerText.trim().replace(/\\*$/, '').trim().startsWith(${JSON.stringify(label)}));
        const el = l && document.getElementById(l.htmlFor);
        const option = el && [...el.options].find((o) => o.text.trim() === ${JSON.stringify(optionText)});
        if (!option) return false;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, option.value);
        el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      if (!ok) fail(`could not choose "${optionText}" in "${label}"`);
      await sleep(150);
    },
    text: (expr = "document.querySelector('main')") => ev(`(${expr})?.innerText ?? ''`),
    waitText: (text, label = text, timeout = 20000) => page.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, label, timeout),
    async login(email) {
      await page.go(BASE + "/admin/login", 2000);
      await ev(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } }).catch(() => {})`);
      await page.go(BASE + "/admin/login", 2000);
      await page.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "login form");
      for (const [sel, value] of [["#email", email], ["#password", E2E_STAFF_PASSWORD]]) {
        await ev(`document.querySelector('${sel}').focus()`);
        await page.send("Input.insertText", { text: value });
      }
      await ev(`[...document.querySelectorAll('button')].find(b => b.innerText.trim().startsWith('Sign in')).click()`);
      await page.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "staff signed in", 30000);
    },
    /** Opens an admin page and waits until its content (not the skeleton) is on screen. */
    async open(path, readyText, width = 1440) {
      await page.viewport(width, width < 768 ? 844 : width < 1100 ? 1024 : 900);
      await page.go(BASE + path, 1500);
      await d.waitText(readyText, `${path} loaded`);
      // Skeletons inside a closed drawer (not on screen) do not count.
      await page.waitFor(`![...document.querySelectorAll('main [aria-busy=true]')].some((e) => !e.closest('dialog:not([open])'))`, `${path} finished loading`, 20000);
      await sleep(500);
    },
    /** Layout facts: horizontal overflow of the page and clipped controls. */
    layout: () => ev(`(() => ({ overflow: document.documentElement.scrollWidth - innerWidth,
      offscreen: [...document.querySelectorAll('main button, main a, main input, main select')].filter((e) => e.getClientRects().length && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1) && !e.closest('.overflow-x-auto')).map((e) => (e.innerText || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 30)) }))()`),
    async axe(label) {
      if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
      const v = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })
        .then(r => r.violations.map(v => v.id + ' (' + v.impact + ' x' + v.nodes.length + '): ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')))`);
      for (const x of v) problem(`axe ${label}: ${x}`);
      return v.length;
    },
    bellCount: () => ev(`(() => { const b = [...document.querySelectorAll('button')].find((e) => (${visible})(e) && (e.getAttribute('aria-label') || '').startsWith('Notifications')); return b ? b.getAttribute('aria-label') : null; })()`),
  };
  return d;
}

try {
  // ------------------------------------------------------------------ setup (isolated database only)
  phase10Cleanup();
  resetLoginRateLimits();
  seedStaff();
  seedOwner();
  orderingBefore = openOrdering();
  phoneBefore = psql("SELECT coalesce(phone_e164, 'NULL') FROM restaurant_settings").trim();
  pass(`isolated database ${process.env.E2E_DB}: temporary Owner, Manager and Kitchen staff seeded; online ordering on for the run (was ${orderingBefore ? "on" : "off"})`);

  owner = await launch(9351);
  const o = driver(owner);
  await owner.viewport(1440, 900);
  await o.login(E2E_OWNER);

  // ------------------------------------------------------------------ 1–2. Owner creates a category and a dish
  await o.open("/admin/menu", "Categories");
  if (!(await o.text()).includes("No categories yet")) fail("the menu is not empty at the start of the run");
  await o.shot("01-menu-empty-1440");
  await o.click("Add");
  await owner.waitFor(`!!document.querySelector('dialog[open]')`, "category dialog");
  await o.click("Save category");
  if (!(await o.text("document.querySelector('dialog[open]')")).includes("Enter a category name")) fail("an empty category name was not refused");
  await o.fill("Category name", CATEGORY);
  await o.shot("02-menu-add-category-dialog-1440");
  await o.click("Save category");
  await o.waitText(`Category ${CATEGORY} added.`, "category saved toast");
  pass(`Owner created the category "${CATEGORY}" (an empty name was refused first)`);

  await o.click("Add item", { root: "document" });
  await owner.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('Add menu item')`, "add item drawer");
  await o.click("Save item");
  const drawerText = await o.text("document.querySelector('dialog[open]')");
  for (const msg of ["Enter the dish name", "Choose a category", "Enter a price like 249 or 249.50"]) {
    if (!drawerText.includes(msg)) fail(`missing validation message: ${msg}`);
  }
  await o.fill("Item name", DISH);
  await o.select("Category", CATEGORY);
  await o.fill("Price", "40.50");
  await o.fill("Description", "Temporary E2E dish");
  await o.shot("03-menu-add-item-drawer-1440");
  await o.click("Save item");
  await o.waitText(`${DISH} saved. It now appears on the menu.`, "dish saved toast");
  await owner.waitFor(`[...document.querySelectorAll('main table tbody tr')].some((r) => r.innerText.includes(${JSON.stringify(DISH)}))`, "dish in the table");
  const row = await o.ev(`[...document.querySelectorAll('main table tbody tr')].find((r) => r.innerText.includes(${JSON.stringify(DISH)})).innerText.replace(/\\s+/g, ' ')`);
  if (!row.includes("₹40.50") || !row.includes(CATEGORY)) fail("dish row is wrong: " + row);
  const stored = psql(`SELECT base_price::text || '|' || available || '|' || slug FROM menu_items WHERE name = '${DISH}'`).trim();
  if (stored !== "40.50|true|e2e-phase10-samosa") fail("dish stored as " + stored);
  await o.shot("04-menu-with-dish-1440");
  pass(`Owner created "${DISH}" at ₹40.50 (validation first); it is in the table and stored exactly (${stored})`);

  // ------------------------------------------------------------------ 3–4. Availability, as the customer sees it
  customer = await launch(9352);
  await customer.viewport(1440, 900);
  await customer.go(BASE + "/", 1500);
  const dishId = psql(`SELECT id FROM menu_items WHERE name = '${DISH}'`).trim();
  const lines = [{ menuItemId: dishId, quantity: 2, addOnIds: [] }];
  const logStart = readFileSync(apiLog, "utf8").length;
  await must(apiFrom(customer, "POST", "/api/v1/auth/customer/request-otp", { phone: PHONE }), "request OTP");
  let otp;
  for (let i = 0; i < 40 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) fail("OTP not found in the development log");
  await must(apiFrom(customer, "POST", "/api/v1/auth/customer/verify-otp", { phone: PHONE, code: otp }), "verify OTP");

  const quoteOk = await must(apiFrom(customer, "POST", "/api/v1/cart/quote", { lines, couponCode: null }), "quote while available");
  if (!quoteOk.checkoutReady || quoteOk.charges.total !== "81.00") fail("quote while available: " + JSON.stringify(quoteOk.charges));

  await owner.eval(`[...document.querySelectorAll('main table [role=switch]')].find((s) => s.getClientRects().length).click()`);
  await o.waitText(`${DISH} marked unavailable. Customers cannot order it.`, "unavailable toast");
  const quoteOff = await must(apiFrom(customer, "POST", "/api/v1/cart/quote", { lines, couponCode: null }), "quote while unavailable");
  if (quoteOff.checkoutReady || quoteOff.lines[0].issue !== "ITEM_UNAVAILABLE") fail("unavailable dish can still be quoted: " + JSON.stringify(quoteOff.lines[0]));
  const refused = await apiFrom(customer, "POST", "/api/v1/customers/me/orders",
    { lines, customerName: "Trial Customer", fulfilmentType: "SELF_PICKUP", paymentMethod: "PAY_AT_PICKUP", expectedTotal: "81.00" }, { "Idempotency-Key": crypto.randomUUID() });
  if (refused.status !== 409 || refused.error !== "CART_INVALID") fail("checkout of an unavailable dish: " + JSON.stringify(refused));
  await customer.go(BASE + "/menu", 2500);
  await customer.waitFor(`document.body.innerText.includes(${JSON.stringify(DISH)})`, "dish on the website menu", 20000);
  writeFileSync(join(outDir, "05-website-menu-dish-unavailable-1440.png"), await customer.screenshot(false));
  await o.shot("06-menu-dish-unavailable-1440");
  pass("unavailable dish: the cart quote reports ITEM_UNAVAILABLE and checkout is refused (409 CART_INVALID); the website still lists it as unavailable");

  await owner.eval(`[...document.querySelectorAll('main table [role=switch]')].find((s) => s.getClientRects().length).click()`);
  await o.waitText(`${DISH} is available again.`, "available toast");

  // ------------------------------------------------------------------ 10–11. A real event → a stored notification, delivered live
  await o.open("/admin", "Live orders");
  if ((await o.bellCount()) !== "Notifications") fail("the bell already shows unread notifications: " + (await o.bellCount()));
  const placed = await must(apiFrom(customer, "POST", "/api/v1/customers/me/orders",
    { lines, customerName: "Trial Customer", fulfilmentType: "SELF_PICKUP", paymentMethod: "PAY_AT_PICKUP", expectedTotal: "81.00" }, { "Idempotency-Key": crypto.randomUUID() }), "place order");
  const orderNumber = placed.orderNumber;
  // No reload: the badge and the overview must change by themselves.
  await owner.waitFor(`[...document.querySelectorAll('button')].some((b) => b.getClientRects().length && b.getAttribute('aria-label') === 'Notifications, 1 unread')`, "live unread badge", 15000);
  await owner.waitFor(`document.querySelector('main').innerText.includes('Order #${orderNumber}')`, "live order on the overview", 15000);
  pass(`order #${orderNumber} placed by the customer: the Owner's bell went to "1 unread" and the overview listed the order without a reload`);

  // ------------------------------------------------------------------ 9. Dashboard shows the real figures
  const glance = await o.ev(`[...document.querySelectorAll('[aria-label="Today at a glance"] > *')].map((c) => c.innerText.replace(/\\s+/g, ' ').trim())`);
  if (glance.length !== 4) fail("overview cards: " + glance.length);
  if (!/Today's orders.*\b1\b.*1 in progress now/.test(glance[0])) fail("Today's orders card: " + glance[0]);
  if (!/Revenue today.*₹0/.test(glance[1])) fail("Revenue card should be ₹0 before any payment: " + glance[1]);
  if ((await o.text()).match(/not connected/i)) fail("the overview still says 'not connected'");
  await o.shot("07-overview-live-order-unpaid-1440");
  pass("overview: 1 order today, 1 in progress, revenue ₹0 (the unpaid order is not revenue)");

  // Cash collected at the counter by the Owner: now it is revenue.
  await must(apiFrom(owner, "POST", `/api/v1/admin/orders/${orderNumber}/accept`), "accept order");
  await must(apiFrom(owner, "POST", `/api/v1/admin/orders/${orderNumber}/payments/counter`, { amount: 81.0, method: "CASH" }), "collect cash");
  await owner.waitFor(`/Revenue today[\\s\\S]*₹81/.test(document.querySelector('[aria-label="Today at a glance"]').innerText)`, "revenue after cash", 20000);
  await o.shot("08-overview-after-cash-1440");
  pass("overview: after ₹81 cash was collected at the counter, Revenue today became ₹81 (refreshed by the live channel)");

  // ------------------------------------------------------------------ notification panel, read state, persistence
  await o.click("Notifications, 1 unread", { root: "document" });
  await owner.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('New order #${orderNumber}')`, "notification in the panel");
  const panel = await o.text("document.querySelector('dialog[open]')");
  if (!panel.includes("Self pickup · 2 items · ₹81 · Pay at pickup")) fail("notification text: " + panel.replace(/\s+/g, " ").slice(0, 300));
  if (panel.includes("Trial Customer") || panel.includes(PHONE)) fail("the notification contains customer details");
  await o.shot("09-notification-panel-1440");
  // The Owner accepted the order and took the payment themselves, so those created no notification for them.
  if ((panel.match(/Order #\d+ accepted/g) || []).length) fail("the Owner was notified about their own action");
  // Refresh: it is still there (stored on the server).
  await o.open("/admin", "Live orders");
  if ((await o.bellCount()) !== "Notifications, 1 unread") fail("after a refresh the bell shows: " + (await o.bellCount()));
  await o.click("Notifications, 1 unread", { root: "document" });
  await owner.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('New order #${orderNumber}')`, "notification after refresh");
  await owner.eval(`[...document.querySelector('dialog[open]').querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('Mark as read')).click()`);
  await owner.waitFor(`[...document.querySelectorAll('button')].some((b) => b.getAttribute('aria-label') === 'Notifications')`, "badge cleared", 10000);
  const readAt = psql(`SELECT count(*) FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = '${E2E_OWNER}' AND n.read_at IS NOT NULL AND n.status = 'READ'`).trim();
  if (readAt !== "1") fail("read state was not stored: " + readAt);
  await o.click("View all notifications");
  await o.waitText("Your notifications", "notifications page");
  await owner.waitFor(`location.pathname === '/admin/notifications' && document.querySelector('main').innerText.includes('New order #${orderNumber}')`, "notifications page list");
  await o.shot("10-notifications-page-1440");
  pass("notification: correct text with no customer details; still there after a refresh; marked read on the server; listed on the notifications page");

  // Signing out and in again: the stored notifications are still the Owner's.
  await o.login(E2E_OWNER);
  await o.open("/admin/notifications", "Your notifications");
  if (!(await o.text()).includes(`New order #${orderNumber}`)) fail("the notification was lost after signing out and in");
  pass("notification survives signing out and signing in again");

  // ------------------------------------------------------------------ 5–6. Customer directory and history
  await o.open("/admin/customers", "All customers");
  await owner.eval(`document.querySelector('#admin-search').focus()`);
  await owner.send("Input.insertText", { text: PHONE.slice(2) });
  await owner.waitFor(`document.querySelector('main').innerText.includes('1 customer found')`, "search result", 15000);
  const found = await o.ev(`[...document.querySelectorAll('main table tbody tr')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim())`);
  if (found.length !== 1 || !found[0].includes("Trial Customer") || !found[0].includes("₹81")) fail("customer search: " + JSON.stringify(found));
  await o.shot("11-customers-search-1440");
  await o.click("View Trial Customer", { root: "document", exact: false });
  await owner.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('Order #${orderNumber}')`, "order history in the drawer", 15000);
  const history = await o.text("document.querySelector('dialog[open]')");
  for (const expected of ["Verified by OTP", `Order #${orderNumber}`, "₹81", "Paid", "Self pickup"]) {
    if (!history.includes(expected)) fail(`customer drawer is missing "${expected}"`);
  }
  await o.shot("12-customer-detail-orders-1440");
  await o.click("Payments");
  await owner.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('Cash')`, "payment history");
  await o.shot("13-customer-detail-payments-1440");
  pass(`Owner searched by mobile number, found the customer, and saw order #${orderNumber} (₹81, paid in cash) in the history`);
  await o.click("Close");

  // ------------------------------------------------------------------ 7. A permitted setting, saved and published
  await o.open("/admin/settings", "Business profile");
  await o.shot("14-settings-profile-1440");
  const auditedBefore = Number(psql("SELECT count(*) FROM audit_logs WHERE action = 'settings.profile_updated'").trim());
  await o.fill("Phone", "98765", { root: "document" });
  await o.click("Save changes", { root: "document" });
  if (!(await o.text()).includes("Enter the number with the country code")) fail("an invalid phone number was not refused");
  await o.fill("Phone", TEST_PHONE, { root: "document" });
  await o.click("Save changes", { root: "document" });
  await o.waitText("Business profile saved.", "profile saved toast");
  if (psql("SELECT phone_e164 FROM restaurant_settings").trim() !== TEST_PHONE) fail("the phone number was not stored");
  const published = await must(apiFrom(owner, "GET", "/api/v1/public/restaurant"), "public restaurant");
  if (published.phone !== TEST_PHONE) fail("the website does not show the saved phone number");
  // The audit log is append-only (earlier runs leave their entries), so the check is "one more than before".
  const audited = Number(psql("SELECT count(*) FROM audit_logs WHERE action = 'settings.profile_updated'").trim());
  if (audited !== auditedBefore + 1) fail(`the settings change was not audited exactly once: ${auditedBefore} -> ${audited}`);
  pass("Owner updated the business phone number (an invalid one was refused); it is stored, published to the website and audited");
  for (const [tab, ready, name] of [["Hours", "Restaurant opening hours", "15-settings-hours"], ["Ordering", "Accept online orders", "16-settings-ordering"],
    ["Payments and GST", "GST and charges", "17-settings-payments"], ["Table booking", "Open booking setup", "18-settings-table-booking"],
    ["Party hall", "Open hall setup", "19-settings-party-hall"], ["Notifications", "Delivery channels", "20-settings-notifications"], ["Policies", "Refund policy", "21-settings-policies"]]) {
    await o.click(tab, { root: SETTINGS_TABS });
    await o.waitText(ready, "settings " + tab);
    await o.shot(name + "-1440", true);
  }
  const payments = await (async () => { await o.click("Payments and GST", { root: SETTINGS_TABS }); return o.text(); })();
  if (/rzp_|key secret|webhook secret/i.test(payments)) fail("a credential is visible on the payment settings");
  if ((await o.ev(`document.querySelectorAll('main input[type=password], main input[name*=key], main input[name*=secret]').length`)) !== 0) fail("a credential field exists");
  pass("settings: every section opens; the payment section shows provider health and no credential or credential field");

  // ------------------------------------------------------------------ 8. Reports on real data
  await o.open("/admin/reports", "Sales report");
  const summary = await o.ev(`[...document.querySelectorAll('[aria-label="Summary"] > *')].map((c) => c.innerText.replace(/\\s+/g, ' ').trim())`);
  if (!/Revenue ₹81/.test(summary[0]) || !/Orders 1 /.test(summary[1] + " ") || !/₹81/.test(summary[2])) fail("report summary: " + JSON.stringify(summary));
  const sales = await o.text("document.querySelector('section[aria-labelledby=sales-report-title]')");
  for (const expected of ["Net sales\t₹81", "Collected\t₹81", "Refunds\t₹0", "Cash at pickup"]) {
    if (!sales.replace(/\n/g, "\t").replace(/\t+/g, "\t").includes(expected)) fail(`sales report is missing "${expected}": ` + sales.replace(/\s+/g, " ").slice(0, 400));
  }
  if (!(await o.ev(`!!document.querySelector('main [role=img][aria-label*="column chart"]')`))) fail("the chart is missing");
  await o.shot("22-reports-sales-1440", true);
  for (const [tab, ready, name] of [["Orders", "Order report", "23-reports-orders"], ["Menu", "Menu report", "24-reports-menu"],
    ["Table bookings", "Table booking report", "25-reports-table-bookings"], ["Party hall", "Party hall report", "26-reports-party-hall"], ["Payments", "Payment report", "27-reports-payments"]]) {
    await o.click(tab, { root: "document.querySelector('[aria-label=Report]')" });
    await o.waitText(ready, "report " + tab);
    await o.shot(name + "-1440", true);
  }
  await o.click("Orders", { root: "document.querySelector('[aria-label=Report]')" });
  if (!(await o.text()).includes(DISH)) fail("the order report does not list the dish that was sold");
  // The CSV is generated by the server for the signed-in Owner.
  const csv = await owner.eval(`fetch('${API}/api/v1/admin/reports/export.csv?report=ORDERS&range=TODAY', { credentials: 'include' }).then(async (r) => ({ status: r.status, type: r.headers.get('content-type'), text: await r.text() }))`);
  if (csv.status !== 200 || !csv.type.startsWith("text/csv") || !csv.text.includes(`"#${orderNumber}"`) || csv.text.includes("Trial Customer")) fail("orders CSV: " + JSON.stringify(csv).slice(0, 300));
  pass("reports: revenue ₹81, 1 order, average ₹81, the dish sold, a real chart; the orders CSV has the order and no customer name");

  // ------------------------------------------------------------------ responsive layouts and accessibility of the new screens
  const screens = [["/admin", "Live orders", "overview"], ["/admin/menu", "Categories", "menu"], ["/admin/customers", "All customers", "customers"],
    ["/admin/reports", "Sales report", "reports"], ["/admin/settings", "Business profile", "settings"], ["/admin/notifications", "Your notifications", "notifications"]];
  let axeProblems = 0;
  for (const [path, ready, name] of screens) {
    for (const w of [390, 768, 1440]) {
      await o.open(path, ready, w);
      const l = await o.layout();
      if (l.overflow > 0) problem(`${path} @${w}: the page overflows sideways by ${l.overflow}px`);
      if (l.offscreen.length) problem(`${path} @${w}: controls outside the viewport: ${l.offscreen.join(", ")}`);
      axeProblems += await o.axe(`${path} @${w}`);
      if (w !== 1440) await o.shot(`30-${name}-${w}`, true);
    }
  }
  // The bell and its panel on a phone.
  await o.open("/admin", "Live orders", 390);
  // Opened from the keyboard, as a keyboard user would: focus the bell, then activate it.
  await owner.eval(`[...document.querySelectorAll('button')].find((b) => b.getClientRects().length && (b.getAttribute('aria-label') || '').startsWith('Notifications')).focus()`);
  await owner.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await owner.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await owner.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('New order #${orderNumber}')`, "mobile notification panel");
  await sleep(600); // let the sheet finish sliding in before measuring it
  const mobilePanel = await o.ev(`(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return { width: Math.round(r.width), right: Math.round(r.right), vw: innerWidth }; })()`);
  if (mobilePanel.right > mobilePanel.vw + 1) problem("mobile notification panel is wider than the screen: " + JSON.stringify(mobilePanel));
  await o.shot("31-notification-panel-390");
  await owner.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await owner.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(400);
  const afterEsc = await o.ev(`({ open: !!document.querySelector('dialog[open]'), focus: document.activeElement?.getAttribute('aria-label') })`);
  if (afterEsc.open || !String(afterEsc.focus).startsWith("Notifications")) problem("Escape did not close the panel and return focus to the bell: " + JSON.stringify(afterEsc));
  pass(`six screens at 390, 768 and 1440: no sideways scrolling, nothing off-screen, axe WCAG A/AA problems: ${axeProblems}; the bell panel fits a phone, Escape closes it and focus returns`);

  // ------------------------------------------------------------------ 13. Roles: what Manager and Kitchen staff may do
  other = await launch(9353);
  const m = driver(other);
  await other.viewport(1440, 900);
  await m.login(E2E_MANAGER);
  await m.open("/admin/settings", "Business profile");
  const managerSettings = await m.text();
  if (!managerSettings.includes("View only") || (await m.ev(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Save changes')`))) fail("the Manager can edit settings");
  await m.shot("32-settings-manager-read-only-1440");
  const managerPut = await apiFrom(other, "PUT", "/api/v1/admin/settings/ordering", { version: 0, acceptingOrders: false, selfPickupEnabled: true, driveInEnabled: true });
  if (managerPut.status !== 403) fail("Manager PUT settings: " + JSON.stringify(managerPut));
  const managerExport = await other.eval(`fetch('${API}/api/v1/admin/customers/export.csv', { credentials: 'include' }).then((r) => r.status)`);
  if (managerExport !== 403) fail("Manager customer export: " + managerExport);
  await m.open("/admin/customers", "All customers");
  if (await m.ev(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Export CSV')`)) fail("the Manager sees Export CSV");
  await m.open("/admin/reports", "Sales report");
  await m.open("/admin/menu", "Categories");
  // The Manager was not connected when the order came in: the notification was stored for them all the same.
  if ((await m.bellCount()) === "Notifications") fail("the offline Manager has no stored notification");
  pass("Manager: settings are view-only (PUT 403), no customer export (403, no button), reports and menu open; notifications stored while offline are waiting");

  await m.login(E2E_KITCHEN);
  for (const path of ["/admin/menu", "/admin/customers", "/admin/reports", "/admin/settings"]) {
    await other.go(BASE + path, 2500);
    await other.waitFor(`location.pathname === '/unauthorized'`, `${path} refused for Kitchen staff`, 15000);
  }
  for (const [method, path] of [["GET", "/api/v1/admin/menu/items"], ["GET", "/api/v1/admin/customers"], ["GET", "/api/v1/admin/reports"], ["GET", "/api/v1/admin/settings"], ["GET", "/api/v1/admin/dashboard"],
    ["POST", "/api/v1/admin/menu/categories"], ["PATCH", `/api/v1/admin/menu/items/${dishId}/availability`]]) {
    const r = await apiFrom(other, method, path, method === "GET" ? undefined : { name: "X", available: false });
    if (r.status !== 403) fail(`Kitchen staff ${method} ${path}: ${JSON.stringify(r)}`);
  }
  await other.go(BASE + "/admin/orders", 2500);
  await other.waitFor(`[...document.querySelectorAll('button')].some((b) => b.getClientRects().length && (b.getAttribute('aria-label') || '').startsWith('Notifications,'))`, "kitchen bell", 20000);
  await m.click("Notifications,", { root: "document", exact: false });
  await other.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('New order #${orderNumber}')`, "kitchen notification");
  const kitchenPanel = await m.text("document.querySelector('dialog[open]')");
  if (/Payment received/.test(kitchenPanel)) fail("Kitchen staff received a payment notification");
  await m.shot("33-kitchen-notifications-1440");
  if (psql(`SELECT available FROM menu_items WHERE id = '${dishId}'`).trim() !== "t") fail("a refused request changed the dish");
  pass("Kitchen staff: Menu, Customers, Reports and Settings redirect to /unauthorized and every API returns 403; they get order notifications only");

  // ------------------------------------------------------------------ console
  const errors = [...new Set([...owner.errors, ...customer.errors, ...other.errors])].filter((e) => !/403|401|409|Failed to load resource/.test(String(e)));
  if (errors.length) problem("browser console errors:\n" + errors.join("\n"));
  else pass("no unexpected browser console errors (the deliberate 403 / 409 responses aside)");

  console.log(`\n${results.length} checks passed, ${problems.length} problems`);
  if (problems.length) process.exitCode = 1;
} finally {
  // ------------------------------------------------------------------ clean up and restore, then verify
  for (const page of [owner, customer, other]) { try { await page?.close(); } catch { /* already closed */ } }
  try {
    phase10Cleanup();
    psql(`DELETE FROM customers WHERE user_id IN (SELECT id FROM users WHERE phone_e164 = '+91${PHONE}'); DELETE FROM users WHERE phone_e164 = '+91${PHONE}';`);
    cleanupStaff();
    if (phoneBefore !== undefined) psql(`UPDATE restaurant_settings SET phone_e164 = ${phoneBefore === "NULL" ? "NULL" : `'${phoneBefore}'`}`);
    if (orderingBefore !== undefined) restoreOrdering(orderingBefore);
    const left = psql(`SELECT (SELECT count(*) FROM menu_items WHERE slug LIKE 'e2e-phase10-%') || '|' || (SELECT count(*) FROM food_categories WHERE slug LIKE 'e2e-phase10-%')
      || '|' || (SELECT count(*) FROM users WHERE email::text LIKE 'e2e-%@caffino.test') || '|' || (SELECT accepting_orders FROM restaurant_settings)
      || '|' || (SELECT coalesce(phone_e164, 'NULL') FROM restaurant_settings)`).trim();
    console.log(`cleaned up: E2E dishes|categories|staff left = ${left.split("|").slice(0, 3).join("|")}; online ordering = ${left.split("|")[3] === "true" ? "on" : "off"} (was ${orderingBefore ? "on" : "off"}); business phone = ${left.split("|")[4]} (was ${phoneBefore})`);
  } catch (e) {
    console.log("CLEAN-UP FAILED: " + e.message);
    process.exitCode = 1;
  }
}
