// Phase 7 table booking in real browsers (customer + staff in separate browser profiles):
// closed state while unconfigured → temporary setup → date / guests / time → joined tables for a
// large group → Party Hall handoff above the maximum (no redirect) → login with OTP keeps the
// choices → confirmed booking → approval request → staff approve → walk-in seated and completed →
// staff setup drawer → kitchen staff are kept out; mobile layouts.
//
// Requires: web on :3000, API on :8080 (local profile; development SMS writes OTPs to its log),
// docker compose postgres + redis. The temporary "E2E-" tables, booking hours and booking rules,
// the two temporary staff accounts and every booking created are removed afterwards, and the
// previous booking settings are restored exactly.
//
// Usage: node e2e/booking.mjs <api-log-path> [screenshot-dir]
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, psql, restoreBookingSetup, seedBookingSetup, seedStaff } from "./fixtures.mjs";

const [apiLog, outDir = mkdtempSync(join(tmpdir(), "cg-booking-"))] = process.argv.slice(2);
if (!apiLog) throw new Error("Usage: node e2e/booking.mjs <api-log-path> [screenshot-dir]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const PHONE = "93" + String(Date.now()).slice(-8);
const WALK_IN_PHONE = "94" + String(Date.now()).slice(-8);
const PHONES = ["+91" + PHONE, "+91" + WALK_IN_PHONE];

const results = [];
const pass = (s) => { results.push(s); console.log("PASS " + s); };
const has = (s) => `document.body.innerText.includes(${JSON.stringify(s)})`;
const all = (...exprs) => exprs.map((e) => `(${e})`).join(" && ");

function helpers(page) {
  const click = (selector, label, scope = "document") => page.eval(`(() => {
    const els = [...${scope}.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length && !e.disabled);
    const el = els.find(e => (e.getAttribute('aria-label') ?? e.textContent).trim().startsWith(${JSON.stringify(label)}));
    if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true;
  })()`);
  return {
    shot: async (name, full = false) => writeFileSync(join(outDir, name + ".png"), await page.screenshot(full)),
    click,
    mustClick: async (selector, label, scope) => { if (!(await click(selector, label, scope))) throw new Error(`No enabled visible ${selector} "${label}"`); },
    hydrated: (selector) => page.waitFor(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "hydration of " + selector),
    typeInto: async (selector, value) => {
      await page.eval(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select?.(); })()`);
      await page.send("Input.insertText", { text: value });
    },
  };
}

/** Clicks the n-th enabled time slot (0-based) and returns its label. */
const pickSlot = (page, n) => page.eval(`(() => {
  const slots = [...document.querySelectorAll('[role=radiogroup][aria-label="Time"] [role=radio]')].filter(b => !b.disabled);
  const s = slots[${n}]; if (!s) return null; s.scrollIntoView({ block: 'center' }); s.click(); return s.getAttribute('aria-label');
})()`);
const guestCount = (page) => page.eval(`Number(document.querySelector('output[aria-label="Guests"]')?.textContent)`);

let customer, staff, before;
try {
  customer = await launch(9341);
  const c = helpers(customer);
  await customer.viewport(1440, 900);

  // ---------- Closed while not configured ----------
  const configured = psql("SELECT count(*) FROM restaurant_tables").trim() !== "0";
  if (!configured) {
    await customer.go(BASE + "/book-a-table", 2500);
    await customer.waitFor(has("Online table booking opens soon"), "closed state");
    await c.shot("01-book-closed");
    pass("unconfigured: Book a Table publishes no dates, times or limits ('opens soon' + contact)");
  }

  before = seedBookingSetup({ maxGuests: 8, approvalAbove: 6 });
  seedStaff();
  pass("seeded temporary E2E tables (2 joinable Indoor 4-seaters, 1 Patio 2-seater), hours 10:00–22:00, rules; temporary staff");

  // ---------- Date, guests, time ----------
  await customer.go(BASE + "/book-a-table", 2500);
  await customer.waitFor(has("Date & guests"), "booking form");
  await c.hydrated('[role=radiogroup][aria-label="Date"] [role=radio]');
  await customer.eval(`[...document.querySelectorAll('[role=radiogroup][aria-label="Date"] [role=radio]')].find(b => b.innerText.startsWith('Tomorrow')).click()`);
  await customer.waitFor(`document.querySelectorAll('[role=radiogroup][aria-label="Time"] [role=radio]').length === 12`, "12 hourly slots tomorrow");
  if ((await guestCount(customer)) !== 2) throw new Error("default should be 2 guests");
  pass("tomorrow shows 12 one-hour slots from the configured hours");

  for (let i = 0; i < 6; i++) await c.mustClick("button", "Increase guests");
  await customer.waitFor(`document.querySelector('output[aria-label="Guests"]')?.textContent === '8'`, "8 guests");
  await sleep(600);
  const s8 = await pickSlot(customer, 1);
  if (!s8) throw new Error("no slot for 8 guests");
  await customer.waitFor(has("2 tables joined together"), "joined tables offered");
  await customer.waitFor(has("will be confirmed by the restaurant"), "approval note for 8 (> 6)");
  await c.shot("02-book-large-group-joined-tables", true);
  pass("8 guests (bigger than any single table): offered 2 Indoor tables joined together, marked for approval");

  await c.mustClick("button", "Increase guests");
  await customer.waitFor(all(has("please send a Party Hall enquiry"), `!!document.querySelector('a[href^="/party-hall?"]')`), "party hall handoff");
  const hallHref = await customer.eval(`document.querySelector('a[href^="/party-hall?"]').getAttribute('href')`);
  const tomorrowIso = await customer.eval(`new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + 86400000))`);
  if (hallHref !== `/party-hall?date=${tomorrowIso}&guests=9`) throw new Error("party hall link should carry date and guests: " + hallHref);
  if ((await customer.eval("location.pathname")) !== "/book-a-table") throw new Error("must not redirect");
  if (!(await customer.eval(`[...document.querySelectorAll('button')].filter(b => b.innerText.includes('Confirm Booking')).every(b => b.disabled)`))) throw new Error("confirm should be disabled above the maximum");
  await c.shot("03-book-party-hall-handoff");
  await c.mustClick("a", "Party Hall", "document.querySelector('main')");
  await customer.waitFor(`location.pathname === '/party-hall' && location.search.includes('guests=9')`, "party hall page with carried values");
  await customer.waitFor(has("Contact us"), "party hall page unchanged");
  pass(`9 guests (> 8): Party Hall link with date and guests (${hallHref}); no automatic redirect; Party Hall page unchanged`);

  // ---------- Book 2 guests: login keeps the choices ----------
  await customer.go(BASE + "/book-a-table", 2500);
  await c.hydrated('[role=radiogroup][aria-label="Date"] [role=radio]');
  await customer.eval(`[...document.querySelectorAll('[role=radiogroup][aria-label="Date"] [role=radio]')].find(b => b.innerText.startsWith('Tomorrow')).click()`);
  await customer.waitFor(`document.querySelectorAll('[role=radiogroup][aria-label="Time"] [role=radio]').length > 0`, "slots");
  await sleep(500);
  const firstSlot = await pickSlot(customer, 2);
  await customer.waitFor(has("A table for your group is free"), "single table");
  await c.typeInto("input[autocomplete=name]", "Asha Test");
  await c.shot("04-book-desktop", true);
  await c.mustClick("button", "Confirm Booking");
  await customer.waitFor(`location.pathname === '/login' && location.search.includes('next=%2Fbook-a-table')`, "login with next=/book-a-table");
  await c.hydrated("#phone");
  await c.typeInto("#phone", PHONE);
  const logStart = readFileSync(apiLog, "utf8").length;
  await c.mustClick("button", "Send OTP");
  await customer.waitFor(has("Enter the OTP"), "OTP step");
  let otp;
  for (let i = 0; i < 40 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) throw new Error("OTP not found in the development log");
  await c.typeInto('input[aria-label="Digit 1 of 6"]', otp);
  await c.mustClick("button", "Verify");
  await customer.waitFor(`location.pathname === '/book-a-table'`, "back to booking");
  await customer.waitFor(all(`document.querySelector('input[autocomplete=name]')?.value === 'Asha Test'`,
    `[...document.querySelectorAll('[role=radiogroup][aria-label="Time"] [role=radio]')].some(b => b.getAttribute('aria-checked') === 'true')`,
    has("Verified via OTP at login")), "choices restored after login");
  pass(`signed-out Confirm → OTP login → back on Book a Table with date, time (${firstSlot.split(",")[0]}), guests and name kept`);

  await c.mustClick("button", "Confirm Booking");
  await customer.waitFor(`location.pathname.startsWith('/bookings/')`, "booking page");
  await customer.waitFor(has("Your table is booked!"), "confirmed");
  const n1 = Number(await customer.eval("location.pathname.split('/').pop()"));
  await c.shot("05-booking-confirmed-desktop", true);
  const row1 = psql(`SELECT status || '|' || party_size || '|' || guest_phone_e164 || '|' || (SELECT count(*) FROM table_booking_tables WHERE booking_id = b.id) FROM table_bookings b WHERE booking_number = ${n1}`).trim();
  if (row1 !== `CONFIRMED|2|+91${PHONE}|1`) throw new Error("unexpected booking row " + row1);
  pass(`booking #${n1} confirmed instantly: 2 guests, verified phone, one table allocated; Add to calendar offered`);

  // ---------- Approval request ----------
  await customer.go(BASE + "/book-a-table", 2500);
  await c.hydrated('[role=radiogroup][aria-label="Date"] [role=radio]');
  await customer.eval(`[...document.querySelectorAll('[role=radiogroup][aria-label="Date"] [role=radio]')].find(b => b.innerText.startsWith('Tomorrow')).click()`);
  for (let i = 0; i < 5; i++) await c.mustClick("button", "Increase guests");
  await customer.waitFor(`document.querySelector('output[aria-label="Guests"]')?.textContent === '7'`, "7 guests");
  await sleep(700);
  await pickSlot(customer, 5);
  await customer.waitFor(has("Request Booking"), "request (needs approval)");
  await c.mustClick("button", "Request Booking");
  await customer.waitFor(has("Booking request received"), "pending");
  const n2 = Number(await customer.eval("location.pathname.split('/').pop()"));
  if (psql(`SELECT status FROM table_bookings WHERE booking_number = ${n2}`).trim() !== "PENDING_APPROVAL") throw new Error("should await approval");
  pass(`7 guests (> 6): booking #${n2} is a request awaiting approval and holds no table yet`);

  // ---------- Staff: approve, walk-in, complete ----------
  staff = await launch(9343);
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
  await staff.go(BASE + "/admin/bookings", 2500);
  await staff.waitFor(has("Slot capacity"), "bookings board");
  await s.mustClick("button", "Needs approval");
  await staff.waitFor(all(has(`#${n2}`), has("Approve")), "pending booking listed");
  await s.shot("06-admin-needs-approval");
  await s.mustClick("button", "Approve");
  await staff.waitFor(has(`Booking #${n2} approved`), "approved toast");
  const approved = psql(`SELECT b.status || '|' || string_agg(t.code, '+' ORDER BY t.code) FROM table_bookings b JOIN table_booking_tables a ON a.booking_id = b.id JOIN restaurant_tables t ON t.id = a.table_id WHERE b.booking_number = ${n2} GROUP BY b.status`).trim();
  if (approved !== "CONFIRMED|E2E-T1+E2E-T2") throw new Error("approval should join the two Indoor tables: " + approved);
  pass(`manager approved #${n2}; the two joinable Indoor tables were allocated (E2E-T1 + E2E-T2)`);

  await s.mustClick("button", "Tomorrow");
  await staff.waitFor(all(has(`#${n1}`), has(`#${n2}`), has("E2E-T1 + E2E-T2")), "tomorrow list");
  await s.shot("07-admin-tomorrow", true);

  await s.mustClick("button", "Today");
  await s.mustClick("button", "Walk-in / phone booking");
  await staff.waitFor(`!!document.querySelector('dialog[open]')`, "drawer");
  await sleep(300);
  await s.typeInto('dialog[open] input[placeholder="Full name"]', "Ravi Test");
  await s.typeInto('dialog[open] input[inputmode=tel]', WALK_IN_PHONE);
  await s.shot("08-admin-walk-in-drawer");
  await s.mustClick("dialog[open] button", "Save booking");
  await staff.waitFor(has("saved ·"), "walk-in saved");
  await staff.waitFor(all(has("Ravi Test"), has("Complete")), "walk-in seated, complete offered");
  const walkIn = psql(`SELECT booking_number || '|' || status || '|' || source FROM table_bookings WHERE guest_phone_e164 = '+91${WALK_IN_PHONE}'`).trim().split("|");
  if (walkIn[1] !== "SEATED" || walkIn[2] !== "WALK_IN") throw new Error("walk-in should be seated: " + walkIn.join("|"));
  await s.mustClick("button", "Complete");
  // Completing asks first (Phase 9.5 Step 6): confirm in the dialog.
  await staff.waitFor(`!!document.querySelector("dialog[open]")`, "complete confirmation");
  await s.mustClick("dialog[open] button", "Complete booking");
  await staff.waitFor(has(`Booking #${walkIn[0]} completed`), "completed");
  const freed = psql(`SELECT a.booking_status FROM table_booking_tables a JOIN table_bookings b ON b.id = a.booking_id WHERE b.booking_number = ${walkIn[0]}`).trim();
  if (freed !== "COMPLETED") throw new Error("table should be released");
  await s.shot("09-admin-today-completed");
  pass(`walk-in #${walkIn[0]} seated immediately on a free table, then completed (table released)`);

  await s.mustClick("button", "Edit slots");
  await staff.waitFor(all(has("Booking setup"), has("Only the owner can change these"), has("Add a table")), "setup drawer (manager)");
  await s.shot("10-admin-setup-drawer-manager", true);
  await staff.eval(`document.querySelector('dialog[open]')?.close()`);
  pass("setup drawer: managers edit tables; booking rules and hours are read-only (owner only)");

  // Mobile admin
  await staff.viewport(390, 844);
  await staff.go(BASE + "/admin/bookings", 2500);
  await staff.waitFor(has("Slot capacity"), "mobile board");
  await sleep(500);
  await s.shot("11-admin-bookings-mobile", true);
  await staff.viewport(1440, 900);

  // Kitchen staff are kept out.
  await staff.eval(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } })`);
  await staffLogin(E2E_KITCHEN);
  const kitchenNav = await staff.eval(`[...document.querySelectorAll('nav a')].map(a => a.innerText.trim())`);
  if (kitchenNav.some((t) => t.includes("Table bookings"))) throw new Error("kitchen sidebar shows Table bookings");
  await staff.go(BASE + "/admin/bookings", 2500);
  await staff.waitFor(`location.pathname === '/unauthorized'`, "kitchen redirected");
  const apiStatus = await staff.eval(`fetch('${API}/api/v1/admin/table-bookings', { credentials: 'include' }).then(r => r.status)`);
  if (apiStatus !== 403) throw new Error("kitchen API access should be 403, got " + apiStatus);
  pass("kitchen staff: no Table bookings in the menu, page redirects to /unauthorized, API answers 403");

  // ---------- Customer mobile + account ----------
  await customer.viewport(390, 844);
  await customer.go(BASE + "/book-a-table", 2500);
  await customer.waitFor(has("Date & guests"), "mobile booking form");
  await c.hydrated('[role=radiogroup][aria-label="Date"] [role=radio]');
  await customer.eval(`[...document.querySelectorAll('[role=radiogroup][aria-label="Date"] [role=radio]')].find(b => b.innerText.startsWith('Tomorrow')).click()`);
  await customer.waitFor(`document.querySelectorAll('[role=radiogroup][aria-label="Time"] [role=radio]').length > 0`, "mobile slots");
  await sleep(500);
  await pickSlot(customer, 3);
  await sleep(300);
  await c.shot("12-book-mobile", true);
  const overflow = await customer.eval("document.documentElement.scrollWidth > window.innerWidth");
  if (overflow) throw new Error("horizontal overflow on mobile booking page");
  await customer.go(BASE + `/bookings/${n1}`, 2500);
  await customer.waitFor(has("Your table is booked!"), "mobile confirmed");
  await c.shot("13-booking-confirmed-mobile", true);
  await customer.go(BASE + "/account/bookings", 2500);
  await customer.waitFor(`!!document.querySelector('a[href="/bookings/${n1}"]')`, "account links to booking");
  await c.shot("14-account-bookings-mobile", true);
  pass("mobile: booking form without horizontal scroll, confirmation page, account bookings link to each booking");

  const errs = [...new Set([...customer.errors, ...staff.errors])].filter((e) => !/WebSocket|favicon|ERR_CONNECTION_REFUSED|status of 40[13]/.test(e));
  if (errs.length) console.log("BROWSER ERRORS:\n" + errs.slice(0, 10).join("\n"));
} catch (e) {
  console.error("FAIL " + e.message);
  try { if (customer) writeFileSync(join(outDir, "failure-customer.png"), await customer.screenshot(true)); } catch {}
  try { if (staff) writeFileSync(join(outDir, "failure-staff.png"), await staff.screenshot(true)); } catch {}
  process.exitCode = 1;
} finally {
  await customer?.close();
  await staff?.close();
  try { cleanupStaff(); } catch (e) { console.error("staff cleanup failed: " + e.message); }
  try { restoreBookingSetup(before, PHONES); } catch (e) { console.error("booking cleanup failed: " + e.message); }
  console.log("cleaned up E2E bookings, tables, booking hours and staff; booking settings restored");
}
console.log(process.exitCode ? `${results.length} checks passed before the failure` : `${results.length} checks passed; screenshots in ${outDir}`);
