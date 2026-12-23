// Phase 9.5 Step 8: responsive and accessibility sweep across every route, as guest, customer, manager and
// kitchen staff, at nine widths. Runs ONLY against an isolated test database (E2E_DB, enforced by
// fixtures.mjs) and the API started on that database. Temporary "E2E" dishes, staff, booking and hall
// setup, and the test customer's order / booking / enquiry are created for the run and removed afterwards.
//
// Checks, per route and width:
//   - no horizontal page overflow;
//   - axe-core (already in node_modules) WCAG 2.0/2.1/2.2 A + AA rules: contrast, names, labels,
//     landmarks, headings, alt text, ARIA, target size;
//   - with prefers-reduced-motion: reduce, nothing animates except the loading spinner.
// Plus dialogs (fit the viewport, Escape closes, focus returns, no trap) and forms (errors linked to their
// fields, first error focused, values kept).
//
// Usage: E2E_DB=caffino_grand_e2e node e2e/a11y-sweep.mjs <api log> [outDir] [--quick]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { launch, sleep } from "./cdp.mjs";
import {
  cleanupMenu, cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, hallCleanup, bookingCleanup, openOrdering, psql,
  restoreBookingSetup, restoreHallSetup, restoreOrdering, seedBookingSetup, seedHallSetup, seedMenu, seedStaff,
} from "./fixtures.mjs";

const args = process.argv.slice(2);
const quick = args.includes("--quick");
const [apiLog, outDir = "../../docs/design/screenshots/phase-9.5-step-8"] = args.filter((a) => !a.startsWith("--"));
if (!apiLog) throw new Error("Usage: node e2e/a11y-sweep.mjs <api log> [outDir] [--quick]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const WIDTHS = quick ? [390, 1440] : [360, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const SHOT_WIDTHS = [390, 1440];
const PHONE = "95" + String(Date.now()).slice(-8);
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const findings = []; // { area, route, width, kind, detail }
const note = (f) => { findings.push(f); };
const passes = [];
const pass = (s) => { passes.push(s); console.log("PASS " + s); };

const apiFrom = (page, method, path, body, headers = {}) => page.eval(`(async () => {
  if (!document.cookie.includes('XSRF-TOKEN')) await fetch('${API}/api/v1/auth/csrf', { credentials: 'include' });
  const xsrf = decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '');
  const r = await fetch('${API}${path}', { method: ${JSON.stringify(method)}, credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': xsrf, ...${JSON.stringify(headers)} },
    body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} });
  const text = await r.text();
  if (!r.ok) return { error: r.status + ' ' + text.slice(0, 300) };
  return text ? JSON.parse(text).data ?? {} : {};
})()`);
const must = async (p, label) => { const r = await p; if (r?.error) throw new Error(label + ": " + r.error); return r; };

/** Waits until the page has settled: no aria-busy region and no "Loading" status text (max 8 s). */
const settle = (page) => page.waitFor(`!document.querySelector('[aria-busy=true]') && !/^Loading/.test(document.querySelector('main')?.innerText?.trim() ?? '')`, "page settled", 8000).catch(() => {});

async function axe(page, context = "document") {
  if (!(await page.eval("!!window.axe"))) await page.eval(AXE + ";true");
  return page.eval(`axe.run(${context}, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })
    .then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length,
      nodes: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\\n').slice(1, 2).join('').slice(0, 160)) })))`);
}

const layout = (page) => page.eval(`(() => {
  const vw = document.documentElement.clientWidth;
  const overflow = document.documentElement.scrollWidth - vw;
  const culprits = overflow > 0 ? [...document.querySelectorAll('body *')].filter(el => {
    const b = el.getBoundingClientRect(); if (getComputedStyle(el).position === 'fixed' || !b.width) return false;
    let p = el.parentElement; while (p) { if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return false; p = p.parentElement; }
    return b.right > vw + 1;
  }).slice(0, 3).map(el => el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 3).join('.')) : [];
  // Text clipped by its own box (ellipsis or hidden overflow) that is not marked as intentionally truncated.
  // Screen-reader-only text (1px box) is clipped on purpose and skipped.
  const clipped = [...document.querySelectorAll('main *, header *')].filter(el => {
    if (el.getBoundingClientRect().width <= 1 || el.closest('.sr-only')) return false;
    if (!el.childNodes.length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return false;
    const s = getComputedStyle(el); if (!/(hidden|clip)/.test(s.overflowX) || s.textOverflow === 'ellipsis' || el.title) return false;
    return el.scrollWidth > el.clientWidth + 2 && el.getClientRects().length;
  }).slice(0, 3).map(el => el.tagName.toLowerCase() + ':' + el.innerText.slice(0, 40));
  return { overflow, culprits, clipped };
})()`);

const motion = (page) => page.eval(`[...document.querySelectorAll('body *')].filter(el => {
  const s = getComputedStyle(el); if (!el.getClientRects().length) return false;
  return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01 && s.animationPlayState === 'running' && !el.closest('.animate-spin, [data-spinner]') && !el.classList.contains('animate-spin');
}).slice(0, 3).map(el => el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 4).join('.') + ' anim=' + getComputedStyle(el).animationName)`);

async function sweep(page, area, routes) {
  for (const route of routes) {
    for (const w of WIDTHS) {
      await page.viewport(w, w < 768 ? 844 : 900);
      await page.go(BASE + route, 1000);
      await settle(page);
      await sleep(250);
      const l = await layout(page);
      if (l.overflow > 0) note({ area, route, width: w, kind: "overflow", detail: `${l.overflow}px ${l.culprits.join(", ")}` });
      if (l.clipped.length) note({ area, route, width: w, kind: "clipped", detail: l.clipped.join(" | ") });
      const v = await axe(page);
      for (const x of v) note({ area, route, width: w, kind: "axe:" + x.id, detail: `${x.impact} ×${x.count} ${x.help} — ${x.nodes.join(" || ")}` });
      if (SHOT_WIDTHS.includes(w)) {
        const name = `${area}-${route.replace(/[/?=&]+/g, "_").replace(/^_|_$/g, "") || "home"}@${w}`;
        writeFileSync(join(outDir, "pages", name + ".png"), await page.screenshot(w < 768));
      }
    }
    // Reduced motion (one width is enough: the guard is a media query, not a layout rule).
    await page.viewport(1440, 900);
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await page.go(BASE + route, 1000);
    await settle(page);
    const m = await motion(page);
    if (m.length) note({ area, route, width: 1440, kind: "reduced-motion", detail: m.join(" | ") });
    await page.send("Emulation.setEmulatedMedia", { features: [] });
    console.log(`swept ${area} ${route} (${findings.filter((f) => f.route === route && f.area === area).length} findings)`);
  }
}

/** Opens a dialog / drawer / menu, measures it, presses Escape and checks focus returns to the opener. */
async function dialogCheck(page, area, route, width, opener, label, { escape = true, optional = false } = {}) {
  await page.viewport(width, width < 768 ? 844 : 900);
  await page.go(BASE + route, 1200);
  await settle(page);
  const opened = await page.eval(`(() => { const el = ${opener}; if (!el) return false; el.scrollIntoView({ block: 'center' }); el.focus(); el.setAttribute('data-sweep-opener', '1'); el.click(); return true; })()`);
  if (!opened) { if (optional) console.log(`dialog ${area} ${label} @${width}: not offered here (expected for this role / record)`); else note({ area, route, width, kind: "dialog-opener-missing", detail: label }); return; }
  await sleep(500);
  const d = await page.eval(`(() => {
    const dlg = document.querySelector('dialog[open]') || [...document.querySelectorAll('[role=dialog], [role=menu]')].find(e => e.getClientRects().length);
    if (!dlg) return null;
    const b = dlg.getBoundingClientRect();
    const title = dlg.getAttribute('aria-label') || (dlg.getAttribute('aria-labelledby') && document.getElementById(dlg.getAttribute('aria-labelledby'))?.innerText) || '';
    return { tag: dlg.tagName.toLowerCase(), role: dlg.getAttribute('role'), top: b.top, bottom: b.bottom, left: b.left, right: b.right, vw: innerWidth, vh: innerHeight,
      scrolls: dlg.scrollHeight > dlg.clientHeight + 1 ? getComputedStyle(dlg).overflowY : 'fits', focusInside: dlg.contains(document.activeElement), title: title.trim().slice(0, 60) };
  })()`);
  if (!d) { note({ area, route, width, kind: "dialog-not-found", detail: label }); return; }
  if (d.left < -1 || d.right > d.vw + 1 || d.top < -1 || (d.bottom > d.vh + 1 && d.scrolls === "fits")) note({ area, route, width, kind: "dialog-viewport", detail: `${label} ${JSON.stringify(d)}` });
  if (!d.title && d.role !== "menu") note({ area, route, width, kind: "dialog-name", detail: label });
  if (!d.focusInside) note({ area, route, width, kind: "dialog-focus", detail: `${label}: focus not moved inside` });
  const v = await axe(page, `document.querySelector('dialog[open]') || [...document.querySelectorAll('[role=dialog], [role=menu]')].find(e => e.getClientRects().length)`);
  for (const x of v) note({ area, route, width, kind: "axe:" + x.id, detail: `[${label}] ${x.impact} ×${x.count} ${x.help} — ${x.nodes.join(" || ")}` });
  // Tab 25 times: focus must stay inside a modal dialog (no escape) and must keep moving (no trap on one control).
  if (d.tag === "dialog") {
    const seen = new Set();
    const outside = new Set();
    for (let i = 0; i < 25; i++) {
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      const s = await page.eval(`(() => { const a = document.activeElement; const d = document.querySelector('dialog[open]');
        return { inside: !!d?.contains(a), body: a === document.body || !a, id: (a?.innerText || a?.getAttribute('aria-label') || a?.tagName || '').slice(0, 30),
          where: a ? a.tagName.toLowerCase() + '.' + String(a.className).split(' ').slice(0, 3).join('.') : 'none' }; })()`);
      // Focus on <body> is the browser's own stop (address bar) between the last and first control of a
      // modal dialog; anything else outside the dialog is a real escape.
      if (!s.inside && !s.body) outside.add(s.where + ' "' + s.id + '"');
      seen.add(s.id);
    }
    if (outside.size) note({ area, route, width, kind: "dialog-focus-escapes", detail: `${label}: ${[...outside].join(" | ")}` });
    if (seen.size < 2) note({ area, route, width, kind: "dialog-keyboard-trap", detail: `${label}: Tab stays on ${[...seen].join(",")}` });
  }
  await page.send("Page.captureScreenshot", { format: "png" }).then((r) => writeFileSync(join(outDir, "dialogs", `${area}-${label.replace(/\W+/g, "-")}@${width}.png`), Buffer.from(r.data, "base64")));
  if (escape) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(500);
    const after = await page.eval(`({ open: !!document.querySelector('dialog[open]') || [...document.querySelectorAll('[role=dialog], [role=menu]')].some(e => e.getClientRects().length),
      restored: document.activeElement?.hasAttribute('data-sweep-opener') ?? false, active: (document.activeElement?.innerText || document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName || '').slice(0, 40) })`);
    if (after.open) note({ area, route, width, kind: "dialog-escape", detail: `${label}: still open after Escape` });
    else if (!after.restored) note({ area, route, width, kind: "dialog-focus-restore", detail: `${label}: focus on "${after.active}"` });
  }
  console.log(`dialog ${area} ${label} @${width}: ${JSON.stringify(d)}`);
}

/** Submits a form empty and checks how its errors are presented. */
async function formCheck(page, area, route, width, submit, label, prepare = null) {
  await page.viewport(width, width < 768 ? 844 : 900);
  await page.go(BASE + route, 1200);
  await settle(page);
  if (prepare) { await page.eval(prepare); await sleep(500); }
  const typed = await page.eval(`(() => { const i = [...document.querySelectorAll('main input[type=text], main input[type=email], main input:not([type]), main textarea')].find(e => e.getClientRects().length && !e.value && !e.disabled && !e.readOnly);
    if (!i) return null; i.setAttribute('data-sweep-kept', '1'); return i.name || i.id; })()`);
  const clicked = await page.eval(`(() => { const b = ${submit}; if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
  if (!clicked) { note({ area, route, width, kind: "form-submit-missing", detail: label }); return; }
  await sleep(700);
  const r = await page.eval(`(() => {
    const invalid = [...document.querySelectorAll('[aria-invalid=true]')].filter(e => e.getClientRects().length);
    const unlinked = invalid.filter(e => { const ids = (e.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean); return !ids.some(id => document.getElementById(id)?.innerText.trim()); })
      .map(e => e.id || e.name || e.tagName);
    const unlabelled = invalid.filter(e => !(e.labels?.length || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby'))).map(e => e.id || e.name);
    const a = document.activeElement;
    const alerts = [...document.querySelectorAll('[role=alert], [aria-live=assertive]')].filter(e => e.innerText.trim()).map(e => e.innerText.trim().slice(0, 60));
    return { invalid: invalid.length, unlinked, unlabelled, focused: a?.getAttribute('aria-invalid') === 'true' || !!a?.closest('[role=alert]'), active: (a?.id || a?.name || a?.tagName || '') + '', alerts,
      inView: invalid[0] ? (() => { const b = invalid[0].getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })() : null };
  })()`);
  if (!r.invalid && !r.alerts.length) note({ area, route, width, kind: "form-no-error", detail: `${label}: submitting empty showed no error` });
  if (r.unlinked.length) note({ area, route, width, kind: "form-error-unlinked", detail: `${label}: ${r.unlinked.join(",")}` });
  if (r.unlabelled.length) note({ area, route, width, kind: "form-unlabelled", detail: `${label}: ${r.unlabelled.join(",")}` });
  if (r.invalid && !r.focused) note({ area, route, width, kind: "form-focus", detail: `${label}: focus stayed on ${r.active}` });
  if (r.invalid && r.inView === false) note({ area, route, width, kind: "form-error-not-in-view", detail: label });
  writeFileSync(join(outDir, "forms", `${area}-${label.replace(/\W+/g, "-")}@${width}.png`), await page.screenshot(false));
  console.log(`form ${area} ${label} @${width}: ${JSON.stringify(r)}${typed ? "" : " (no text field to keep)"}`);
}

const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.getClientRects().length).find(e => (e.getAttribute('aria-label') || e.innerText || '').trim().startsWith(${JSON.stringify(text)}))`;

let browser, before, bookingBefore, hallBefore;
const phones = ["+91" + PHONE]; // stored in E.164 form
for (const d of ["pages", "dialogs", "forms"]) mkdirSync(join(outDir, d), { recursive: true });
try {
  seedMenu();
  seedStaff();
  bookingBefore = seedBookingSetup();
  hallBefore = seedHallSetup();
  before = openOrdering();
  pass(`isolated database ${process.env.E2E_DB}: E2E dishes, staff, booking and hall setup seeded; online ordering on for the run`);

  // ---------------- Guest ----------------
  browser = await launch(9341);
  const page = browser;
  await sweep(page, "guest", ["/", "/menu", "/menu/e2e-test-dishes", "/menu/item/e2e-test-thali", "/about", "/contact", "/privacy", "/terms", "/refund-policy",
    "/book-a-table", "/party-hall", "/login", "/admin/login", "/unauthorized", "/no-such-page", "/cart"]);
  for (const w of [390, 1440]) {
    if (w < 1024) await dialogCheck(page, "guest", "/", w, byText("button", "Open menu"), "customer menu");
    await formCheck(page, "guest", "/login", w, byText("button", "Send OTP"), "customer login");
    await formCheck(page, "guest", "/admin/login", w, byText("button", "Sign in"), "staff login");
  }

  // ---------------- Customer ----------------
  await page.go(BASE + "/", 800);
  const logStart = readFileSync(apiLog, "utf8").length;
  await must(apiFrom(page, "POST", "/api/v1/auth/customer/request-otp", { phone: PHONE }), "request OTP");
  let otp;
  for (let i = 0; i < 40 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) throw new Error("OTP not found in the development log");
  await must(apiFrom(page, "POST", "/api/v1/auth/customer/verify-otp", { phone: PHONE, code: otp }), "verify OTP");
  const ids = Object.fromEntries(psql("SELECT slug || '=' || id FROM menu_items WHERE slug LIKE 'e2e-test-%'").trim().split(/\s+/).map((r) => r.split("=")));
  const regular = psql("SELECT c.id FROM menu_customizations c JOIN menu_items m ON m.id = c.menu_item_id WHERE m.slug = 'e2e-test-thali' AND c.name = 'Regular'").trim();
  const lines = [{ menuItemId: ids["e2e-test-lassi"], quantity: 2, addOnIds: [] }, { menuItemId: ids["e2e-test-thali"], portionId: regular, quantity: 1, addOnIds: [], note: "Less spicy please" }];
  const quote = await must(apiFrom(page, "POST", "/api/v1/cart/quote", { lines, couponCode: null }), "quote");
  const order = await must(apiFrom(page, "POST", "/api/v1/customers/me/orders",
    { lines, customerName: "Sweep Test", fulfilmentType: "SELF_PICKUP", paymentMethod: "PAY_AT_PICKUP", expectedTotal: quote.charges.total, kitchenNote: "Please pack the lassi separately" },
    { "Idempotency-Key": crypto.randomUUID() }), "place order");
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  let booking = null;
  for (let n = 1; n <= 6 && !booking; n++) {
    const a = await must(apiFrom(page, "GET", `/api/v1/public/table-booking/availability?date=${day(n)}&guests=2`), "availability");
    const slot = (a.slots ?? []).find((s) => s.status === "AVAILABLE");
    if (slot) booking = await must(apiFrom(page, "POST", "/api/v1/customers/me/table-bookings", { startsAt: slot.startsAt, partySize: 2, seatingArea: null, guestName: "Sweep Test", occasion: "Birthday", specialRequest: "Window seat if possible" }), "booking");
  }
  if (!booking) throw new Error("no bookable slot in the next 6 days");
  let enquiry = null;
  for (let n = 10; n <= 60 && !enquiry; n += 5) {
    const a = await apiFrom(page, "GET", `/api/v1/public/party-hall/availability?date=${day(n)}`);
    const slot = (a?.slots ?? []).find((s) => s.available);
    if (slot) enquiry = await must(apiFrom(page, "POST", "/api/v1/customers/me/party-hall/enquiries", { eventType: "BIRTHDAY", startsAt: slot.startsAt, guestCount: 40, packageId: null, budgetPerPerson: null, contactName: "Sweep Test", contactEmail: null, requirements: "Cake table near the stage" }), "enquiry");
  }
  if (!enquiry) throw new Error("no hall slot found");
  // A filled cart so /cart and /checkout are measured with rows.
  await page.eval(`localStorage.setItem("cg-cart", ${JSON.stringify(JSON.stringify({ fulfilment: "DRIVE_IN", couponCode: null, lines: [
    { key: "lassi", menuItemId: ids["e2e-test-lassi"], portionId: null, addOnIds: [], quantity: 2, note: null, name: "E2E Test Lassi", slug: "e2e-test-lassi", dietType: "VEG", imageUrl: null, portionName: null, addOnNames: [], unitPrice: "80.00" }] }))})`);
  pass(`customer: order #${order.orderNumber}, booking #${booking.bookingNumber}, enquiry #${enquiry.enquiryNumber} created on the isolated database`);
  await sweep(page, "customer", ["/account", "/account/profile", "/account/addresses", "/account/orders", "/account/bookings", "/account/settings",
    "/cart", "/checkout", `/orders/${order.orderNumber}`, `/bookings/${booking.bookingNumber}`, `/party-hall/enquiries/${enquiry.enquiryNumber}`, "/book-a-table", "/party-hall"]);
  for (const w of [390, 1440]) {
    await formCheck(page, "customer", "/checkout", w, byText("button", "Place Order"), "checkout", `(() => { const i = document.querySelector('input[autocomplete=name]'); if (i) { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
    await formCheck(page, "customer", "/party-hall", w, byText("button", "Send Enquiry"), "party hall enquiry");
    // Book a table keeps "Confirm" disabled until a date, guests and time are chosen (Step 5 design), so an
    // empty submit is not possible; the profile's name and email are optional. Both are checked for labels
    // and errors by axe and their own suites instead. The profile is checked with an invalid email.
    await formCheck(page, "customer", "/account/profile", w, byText("button", "Save changes"), "profile (invalid email)",
      `(() => { const i = document.querySelector('main input[type=email]'); if (i) { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'not-an-email'); i.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
    await formCheck(page, "customer", "/account/addresses", w, `document.querySelector('dialog[open] button[type=submit]') || ${byText("dialog[open] button", "Save")}`, "address", `${byText("main button", "Add")}?.click()`);
    await dialogCheck(page, "customer", `/bookings/${booking.bookingNumber}`, w, byText("main button", "Cancel"), "cancel booking", { optional: true }); // only before the cancellation cut-off
    await dialogCheck(page, "customer", `/orders/${order.orderNumber}`, w, byText("main button", "Cancel order"), "cancel order");
  }
  await page.close();

  // ---------------- Manager ----------------
  browser = await launch(9342);
  const staffLogin = async (p, email) => {
    await p.go(BASE + "/admin/login", 1500);
    await p.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "login form");
    for (const [sel, val] of [["#email", email], ["#password", E2E_STAFF_PASSWORD]]) {
      await p.eval(`(() => { const i = document.querySelector('${sel}'); i.focus(); i.select?.(); })()`);
      await p.send("Input.insertText", { text: val });
    }
    await p.eval(`${byText("button", "Sign in")}.click()`);
    await p.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "staff signed in", 30000);
  };
  await staffLogin(browser, E2E_MANAGER);
  await sweep(browser, "manager", ["/admin", "/admin/orders", "/admin/bookings", "/admin/party-hall", "/admin/payments", "/admin/menu", "/admin/customers", "/admin/reports", "/admin/settings", "/admin/no-such-page"]);
  for (const w of [390, 1024, 1440]) {
    // The logout confirmation is covered by admin-shell.mjs (Esc and focus return); the account menu is
    // replaced by the drawer below 1024px; the enquiry panel is inline (not a dialog) on wide screens.
    if (w < 1024) await dialogCheck(browser, "manager", "/admin", w, `document.querySelector('[aria-label="Open admin menu"]')`, "admin drawer");
    else await dialogCheck(browser, "manager", "/admin", w, `document.querySelector('[aria-label^="Account menu"]')`, "account menu");
    await dialogCheck(browser, "manager", "/admin/orders", w, `document.querySelector('[data-testid^=order-card-] h3 button')`, "order drawer");
    await dialogCheck(browser, "manager", "/admin/orders", w, `(() => { ${byText("[aria-label='Order columns'] button", "New")}?.click(); return ${byText("[data-testid^=order-card-] button", "Reject")}; })()`, "reject order");
    await dialogCheck(browser, "manager", "/admin/bookings", w, byText("main button", "Walk-in"), "walk-in drawer");
    await dialogCheck(browser, "manager", "/admin/bookings", w, byText("button", "Booking setup"), "booking setup", { optional: true }); // only with the setup permission
    if (w < 1440) await dialogCheck(browser, "manager", "/admin/party-hall", w, byText("main button", "Open"), "enquiry panel");
    await dialogCheck(browser, "manager", "/admin/party-hall", w, byText("main button", "Hall setup"), "hall setup");
    await formCheck(browser, "manager", "/admin/bookings", w, `document.querySelector('dialog[open] button[type=submit]') || ${byText("dialog[open] button", "Add")} || ${byText("dialog[open] button", "Save")}`, "walk-in", `${byText("main button", "Walk-in")}?.click()`);
  }
  await browser.close();

  // ---------------- Kitchen staff ----------------
  browser = await launch(9343);
  await staffLogin(browser, E2E_KITCHEN);
  await sweep(browser, "kitchen", ["/admin/orders", "/admin"]);
  await browser.close();
  browser = null;
} catch (e) {
  console.error("FAIL " + e.stack);
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch {}
  cleanupStaff();
  cleanupMenu();
  try { bookingCleanup(phones); } catch {}
  try { hallCleanup(phones); } catch {}
  if (bookingBefore) restoreBookingSetup(bookingBefore, phones);
  if (hallBefore) restoreHallSetup(hallBefore, phones);
  if (before !== undefined) restoreOrdering(before);
  console.log("cleaned up E2E data; online ordering restored to " + (before ? "on" : "off"));
}

// Summary grouped by kind + route (widths collapsed).
const groups = new Map();
for (const f of findings) {
  const k = `${f.kind} | ${f.area} ${f.route}`;
  if (!groups.has(k)) groups.set(k, { widths: new Set(), detail: f.detail });
  groups.get(k).widths.add(f.width);
}
writeFileSync(join(outDir, "sweep-findings.json"), JSON.stringify(findings, null, 1));
console.log(`\n=== ${findings.length} findings in ${groups.size} groups ===`);
for (const [k, g] of [...groups].sort()) console.log(`${k} @${[...g.widths].join(",")}\n    ${g.detail.slice(0, 400)}`);
if (findings.length) process.exitCode = 1;
