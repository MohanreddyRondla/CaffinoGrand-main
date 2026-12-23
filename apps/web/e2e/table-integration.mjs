// Admin tables → database → customer Book a Table page, end to end in two real browsers.
//   E2E_DB=caffino_grand_e2e node e2e/table-integration.mjs <api log>
// Requires web on :3000 and the API on :8080 started with POSTGRES_DB=<E2E_DB> (local profile; OTPs go to its log).
//
// Safety: every database fixture refuses unless E2E_DB names an isolated test database (never the business one).
// The run refuses to start if that database already has tables or table-booking hours, and at the end removes
// what it made (tables T1–T3, its booking, the hours) and restores the previous booking rules exactly.
//
// The journey (the steps in the task): the Owner creates T1 (2 seats) while the booking rules are not set and the
// customer page is still closed (the reported symptom); sets the rules; creates T2 (4) and T3 (6); a fresh customer
// session sees the three tables reflected and is offered the right table for 2, 4 and 6 guests; the Owner switches
// T2 off and the customer's next request no longer uses it; the customer books for 6; the booking shows in the
// admin and that table is blocked for that time.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";
import { E2E_OWNER, E2E_STAFF_PASSWORD, psql, resetLoginRateLimits, seedOwner } from "./fixtures.mjs";

const apiLog = process.argv[2];
if (!apiLog) throw new Error("Usage: E2E_DB=caffino_grand_e2e node e2e/table-integration.mjs <api log>");
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "design", "screenshots", "table-integration"); mkdirSync(OUT, { recursive: true });
const PHONE = "95" + String(Date.now()).slice(-8);
const SETTING_COLUMNS = ["table_booking_enabled", "table_booking_duration_minutes", "table_turnover_buffer_minutes", "booking_grace_period_minutes",
  "booking_advance_days", "max_guests_per_booking", "approval_required_above_guests", "table_cancellation_cutoff_minutes"];

const problems = []; let passed = 0;
const pass = (m) => { passed++; console.log("PASS " + m); };
const fail = (m) => { problems.push(m); console.log("PROBLEM " + m); };
const tools = (page) => {
  const ev = (e) => page.eval(e);
  return {
    ev,
    hydrated: (sel) => page.waitFor(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps')); })()`, "ready " + sel, 90000),
    type: async (sel, value) => { await ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.select?.(); })()`); await page.send("Input.insertText", { text: value }); },
    click: (sel, text) => ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length).find((e) => (e.getAttribute('aria-label') ?? e.textContent).trim().startsWith(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`),
    has: (text) => `document.body.innerText.includes(${JSON.stringify(text)})`,
    shot: async (name, full = false) => writeFileSync(join(OUT, name + ".png"), await page.screenshot(full)),
    /** Types into the field whose label starts with the text (inside the open dialog). */
    field: async (label, value) => {
      const ok = await ev(`(() => { const l = [...document.querySelectorAll('dialog[open] label')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); const i = l && (document.getElementById(l.htmlFor) ?? l.querySelector('input')); if (!i) return false; i.focus(); i.select(); return true; })()`);
      if (!ok) throw new Error("field not found: " + label);
      await page.send("Input.insertText", { text: String(value) });
    },
  };
};
const api = (page, method, path, body) => page.eval(`fetch(${JSON.stringify(API + path)}, { method: ${JSON.stringify(method)}, credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} }).then(async (r) => JSON.stringify({ status: r.status, body: await r.json().catch(() => null) }))`).then(JSON.parse);
const db = (sql) => psql(sql).trim();

// ---------- guard and starting state ----------
const existing = { tables: Number(db("SELECT count(*) FROM restaurant_tables")), hours: Number(db("SELECT count(*) FROM business_hours WHERE service = 'TABLE_BOOKING'")) };
if (existing.tables || existing.hours) throw new Error(`The test database already has ${existing.tables} table(s) and ${existing.hours} booking-hours window(s); this run only starts from an unconfigured booking setup.`);
const before = db(`SELECT ${SETTING_COLUMNS.map((c) => `coalesce(${c}::text, 'NULL')`).join(" || '|' || ")} FROM restaurant_settings`).split("|");
db(`UPDATE restaurant_settings SET table_booking_enabled = true, table_booking_duration_minutes = NULL, table_turnover_buffer_minutes = NULL,
    booking_advance_days = NULL, max_guests_per_booking = NULL, approval_required_above_guests = NULL, booking_grace_period_minutes = NULL, table_cancellation_cutoff_minutes = NULL`);
seedOwner(); resetLoginRateLimits();

const staff = await launch(9421); const s = tools(staff);
const customer = await launch(9422); const c = tools(customer);
const TIME = `[...document.querySelectorAll('[role=radiogroup][aria-label="Time"] [role=radio]')]`;
const DATE = `[...document.querySelectorAll('[role=radiogroup][aria-label="Date"] [role=radio]')]`;
const openSetup = async () => {
  await staff.go(BASE + "/admin/bookings", 3000);
  await staff.waitFor(`(() => { const b = [...document.querySelectorAll('main button')].find((x) => x.textContent.trim() === 'Tables and setup'); return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps')); })()`, "bookings board", 90000); await sleep(800);
  await s.click("main button", "Tables and setup");
  await staff.waitFor(`!!document.querySelector('dialog[open]') && [...document.querySelectorAll('dialog[open] h3')].some((h) => h.textContent === 'Tables')`, "setup drawer", 30000); await sleep(600);
};
const addTable = async (code, seats) => {
  await s.field("Table code", code); await s.field("Seats (maximum guests)", seats);
  await s.click("dialog[open] button", "Add table");
  await staff.waitFor(`[...document.querySelectorAll('dialog[open] li')].some((li) => li.innerText.startsWith(${JSON.stringify(code)}))`, "table " + code + " listed", 20000); await sleep(500);
};
const tablesInDb = () => db("SELECT string_agg(code || ':' || max_capacity || ':' || CASE WHEN active THEN 'on' ELSE 'off' END, ', ' ORDER BY code) FROM restaurant_tables");

try {
  // ---------- 1. Owner signs in ----------
  await staff.viewport(1440, 900);
  await staff.go(BASE + "/admin/login", 2500); await s.hydrated("#email");
  await s.type("#email", E2E_OWNER); await s.type("#password", E2E_STAFF_PASSWORD);
  await s.click("button", "Sign in");
  await staff.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "Owner signed in", 30000);
  pass("step 1: signed in to the admin as an Owner (isolated test database)");

  // ---------- the reported symptom: a table exists, but the customer page is closed ----------
  await openSetup();
  await addTable("T1", 2);
  const closed = JSON.parse(await s.ev(`JSON.stringify({ status: document.querySelector('dialog[open] [role=status]').innerText.replace(/\\s+/g, ' '), summary: [...document.querySelectorAll('dialog[open] p[aria-live]')].map((p) => p.innerText.replace(/\\s+/g, ' ')).join(' ') })`));
  await s.shot("01-admin-table-added-but-booking-closed");
  await customer.viewport(1440, 900);
  await customer.go(BASE + "/book-a-table", 3000);
  await customer.waitFor(`${c.has("Online table booking opens soon")} || ${TIME}.length > 0`, "customer page", 90000);
  const customerClosed = await c.ev(c.has("Online table booking opens soon"));
  await c.shot("02-customer-page-closed-while-rules-are-missing");
  if (tablesInDb() !== "T1:2:on" || !customerClosed || !/Customers cannot book a table yet/.test(closed.status) || !/slot length/i.test(closed.status) || !/1 of 1 table is active/.test(closed.summary))
    fail(`symptom: db "${tablesInDb()}", customer closed ${customerClosed}, admin says "${closed.status.slice(0, 160)}" / "${closed.summary}"`);
  else pass(`step 2 and the reported symptom: T1 (2 seats) is saved in the database, but the customer page is closed; the admin now says why: "${closed.status.slice(0, 118)}…"`);

  // ---------- booking rules and hours (the missing configuration), through the admin API as the Owner ----------
  const rules = await api(staff, "PUT", "/api/v1/admin/table-booking/settings", { enabled: true, durationMinutes: 60, turnoverBufferMinutes: 0, advanceDays: 7, maxGuests: 10, approvalAboveGuests: null, gracePeriodMinutes: null, cancellationCutoffMinutes: null, cancellationPolicy: null });
  const hours = await api(staff, "PUT", "/api/v1/admin/table-booking/hours", { windows: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, opensAt: "10:00", closesAt: "22:00", closesNextDay: false })) });
  if (rules.status !== 200 || hours.status !== 200) throw new Error("could not set the booking rules or hours: " + JSON.stringify([rules.status, hours.status, rules.body?.error ?? hours.body?.error]));

  // ---------- 3–5. T2 (4 seats) and T3 (6 seats) ----------
  await openSetup();
  await addTable("T2", 4); await addTable("T3", 6);
  const open = JSON.parse(await s.ev(`JSON.stringify({ status: document.querySelector('dialog[open] [role=status]').innerText.replace(/\\s+/g, ' '), summary: [...document.querySelectorAll('dialog[open] p[aria-live]')].map((p) => p.innerText.replace(/\\s+/g, ' ')).join(' ') })`));
  await s.shot("03-admin-three-tables-booking-open", true);
  if (tablesInDb() !== "T1:2:on, T2:4:on, T3:6:on" || !/Open to customers/.test(open.status) || !/3 of 3 tables are active/.test(open.summary) || !/offered these tables now/.test(open.summary))
    fail(`after adding tables: db "${tablesInDb()}", admin "${open.status.slice(0, 80)}" / "${open.summary}"`);
  else pass(`steps 3–5: T2 (4) and T3 (6) added and saved (database: ${tablesInDb()}); the admin shows "Open to customers" and "${open.summary.slice(0, 70)}…"`);

  // ---------- 6–9. A fresh customer session ----------
  await customer.go(BASE + "/book-a-table", 3000);
  await customer.waitFor(`${TIME}.length > 0`, "booking form with times", 90000); await sleep(800);
  await c.ev(`${DATE}[1]?.click()`); await sleep(1500);                         // tomorrow: every slot of the day is still ahead
  await customer.waitFor(`${TIME}.length > 0`, "times for tomorrow", 30000);
  const hint = await c.ev(`[...document.querySelectorAll('main p, main span')].map((e) => e.innerText).find((t) => /can be booked online/.test(t)) ?? ''`);
  const date = await c.ev(`fetch(${JSON.stringify(API)} + '/api/v1/public/table-booking').then((r) => r.json()).then((j) => j.data.dates[1])`);
  const offer = async (guests) => { const r = await c.ev(`fetch(${JSON.stringify(API)} + '/api/v1/public/table-booking/availability?date=${date}&guests=${guests}').then((r) => r.json()).then((j) => JSON.stringify({ seatable: j.data.seatable, first: j.data.slots[0].status, seats: j.data.slots[0].options[0]?.seats ?? null, start: j.data.slots[0].startsAt, body: JSON.stringify(j) }))`); return JSON.parse(r); };
  const two = await offer(2);
  await c.shot("04-customer-sees-configured-tables-2-guests");
  if (!/3 tables can be booked online; the largest seats 6/.test(hint) || two.first !== "AVAILABLE" || two.seats !== 2 || /"id"|"code"|"T[123]"/.test(two.body))
    fail(`customer with 2 guests: hint "${hint}", ${JSON.stringify({ first: two.first, seats: two.seats })}`);
  else pass(`steps 6–9: a fresh customer session shows "${hint.slice(0, 55)}…"; 2 guests are offered a 2-seat table; no table code or id is sent to the browser`);

  // ---------- 10–11. Guest count changes eligibility ----------
  for (let i = 0; i < 2; i++) { await c.ev(`document.querySelector('button[aria-label="Increase guests"]').click()`); await sleep(300); }
  await customer.waitFor(`document.querySelector('output[aria-label="Guests"]').textContent === '4'`, "4 guests", 15000); await sleep(1500);
  const four = await offer(4); const six = await offer(6); const seven = await offer(7);
  for (let i = 0; i < 3; i++) { await c.ev(`document.querySelector('button[aria-label="Increase guests"]').click()`); await sleep(300); }
  await customer.waitFor(c.has("We don't have a table for 7 guests"), "no table for 7", 20000);
  await c.shot("05-customer-no-table-for-7-guests");
  if (four.seats !== 4 || six.seats !== 6 || seven.seatable !== false || seven.first !== "FULL") fail(`eligibility: 4→${four.seats} seats, 6→${six.seats} seats, 7 seatable ${seven.seatable}/${seven.first}`);
  else pass("steps 10–11: 4 guests are offered the 4-seat table, 6 guests the 6-seat table, and 7 guests are told no table can seat them (with the largest group that can be)");

  // ---------- 12–14. Switch T2 off in the admin ----------
  await openSetup();
  await s.ev(`(() => { const li = [...document.querySelectorAll('dialog[open] li')].find((x) => x.innerText.startsWith('T2')); [...li.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Edit').click(); })()`); await sleep(500);
  await s.ev(`(() => { const l = [...document.querySelectorAll('dialog[open] label')].find((x) => x.textContent.includes('Active (available for bookings)')); (document.getElementById(l.htmlFor) ?? l.querySelector('input')).click(); })()`); await sleep(300);
  await s.click("dialog[open] button", "Save table");
  await staff.waitFor(`[...document.querySelectorAll('dialog[open] p[aria-live]')].some((p) => /2 of 3 tables are active/.test(p.innerText))`, "T2 switched off", 20000); await sleep(400);
  await s.shot("06-admin-T2-switched-off", true);
  await customer.go(BASE + "/book-a-table", 3000);
  await customer.waitFor(`${TIME}.length > 0`, "booking form", 90000); await sleep(800);
  const hint2 = await c.ev(`[...document.querySelectorAll('main p, main span')].map((e) => e.innerText).find((t) => /can be booked online/.test(t)) ?? ''`);
  const fourAfter = await offer(4);
  await c.shot("07-customer-after-T2-switched-off");
  if (tablesInDb() !== "T1:2:on, T2:4:off, T3:6:on" || !/2 tables can be booked online/.test(hint2) || fourAfter.seats !== 6)
    fail(`after switching T2 off: db "${tablesInDb()}", hint "${hint2}", 4 guests now get ${fourAfter.seats} seats`);
  else pass(`steps 12–14: T2 switched off in the admin (database: ${tablesInDb()}); on refresh the customer sees "2 tables can be booked online" and 4 guests are now offered the 6-seat table, not T2`);

  // ---------- 15. A test booking: 6 guests ----------
  await customer.go(BASE + "/login", 2500); await c.hydrated("#phone");
  const logStart = statSync(apiLog).size;
  await c.type("#phone", PHONE); await c.click("button", "Send OTP");
  await customer.waitFor(c.has("Enter the OTP"), "OTP step", 30000);
  let otp; for (let i = 0; i < 60 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) throw new Error("OTP not found in the development log");
  await c.type('input[aria-label="Digit 1 of 6"]', otp); await c.click("button", "Verify");
  await customer.waitFor(`location.pathname !== '/login'`, "customer signed in", 30000);
  await customer.go(BASE + "/book-a-table", 3000);
  await customer.waitFor(`${TIME}.length > 0`, "booking form", 90000); await sleep(800);
  await c.ev(`${DATE}[1]?.click()`); await sleep(1200);
  for (let i = 0; i < 4; i++) { await c.ev(`document.querySelector('button[aria-label="Increase guests"]').click()`); await sleep(300); }
  await customer.waitFor(`document.querySelector('output[aria-label="Guests"]').textContent === '6'`, "6 guests", 15000); await sleep(1500);
  await customer.waitFor(`${TIME}.some((r) => r.getAttribute('aria-disabled') !== 'true' && !r.disabled)`, "a free time", 20000);
  await c.ev(`${TIME}.find((r) => r.getAttribute('aria-disabled') !== 'true' && !r.disabled).click()`); await sleep(600);
  await c.type("input[autocomplete=name]", "Test Guest");
  await customer.waitFor(`[...document.querySelectorAll('button')].filter((b) => /Confirm Booking/.test(b.innerText)).some((b) => !b.disabled)`, "confirm enabled", 20000);
  await c.shot("08-customer-ready-to-book-6-guests", true);
  await c.click("button", "Confirm Booking");
  try { await customer.waitFor(`/^\\/bookings\\/\\d+/.test(location.pathname)`, "booking confirmed", 40000); }
  catch (e) { console.log("  at timeout: " + (await c.ev(`JSON.stringify({ path: location.pathname + location.search, alerts: [...document.querySelectorAll('[role=alert], [role=status]')].map((x) => x.innerText.replace(/\\s+/g, ' ').slice(0, 160)).filter(Boolean).slice(0, 6), buttons: [...document.querySelectorAll('button')].filter((b) => /Confirm Booking|Request/.test(b.innerText)).map((b) => b.innerText.trim() + (b.disabled ? ' (disabled)' : '') + (b.getClientRects().length ? '' : ' (hidden)')), name: document.querySelector('input[autocomplete=name]')?.value })`))); throw e; }
  await sleep(1500);
  const number = Number(await c.ev(`location.pathname.split('/')[2]`));
  await c.shot("09-customer-booking-confirmed");
  const row = db(`SELECT b.status || '|' || b.party_size || '|' || b.starts_at || '|' || coalesce((SELECT string_agg(t.code, ',') FROM table_booking_tables a JOIN restaurant_tables t ON t.id = a.table_id WHERE a.booking_id = b.id), '') FROM table_bookings b WHERE b.booking_number = ${number}`).split("|");
  if (row[0] !== "CONFIRMED" || row[1] !== "6" || row[3] !== "T3") fail(`booking #${number}: ${row.join(" | ")}`);
  else pass(`step 15: the customer booked for 6 guests; booking #${number} is CONFIRMED and the server gave it table ${row[3]} (the only one that seats 6)`);

  // ---------- 16. It appears in the admin, and the table is blocked for that time ----------
  const admin = await api(staff, "GET", `/api/v1/admin/table-bookings/${number}`);
  await staff.go(BASE + "/admin/bookings", 3000);
  await staff.waitFor(`!!document.querySelector('main')`, "bookings board", 60000); await sleep(1500);
  await s.click("main button", "Upcoming"); await sleep(2000);
  const onBoard = await s.ev(`document.querySelector('main').innerText.includes('#${number}') || document.querySelector('main').innerText.includes('${number}')`);
  await s.shot("10-admin-booking-listed", true);
  const startIso = new Date(row[2].replace(" ", "T").replace(/\+00$/, "Z")).toISOString();
  const blocked = JSON.parse(await c.ev(`fetch(${JSON.stringify(API)} + '/api/v1/public/table-booking/availability?date=${date}&guests=6').then((r) => r.json()).then((j) => JSON.stringify(j.data.slots.map((x) => ({ start: x.startsAt, status: x.status }))))`));
  const atThatTime = blocked.find((x) => new Date(x.start).toISOString() === startIso);
  const others = blocked.filter((x) => new Date(x.start).toISOString() !== startIso);
  const small = JSON.parse(await c.ev(`fetch(${JSON.stringify(API)} + '/api/v1/public/table-booking/availability?date=${date}&guests=2').then((r) => r.json()).then((j) => JSON.stringify(j.data.slots.map((x) => ({ start: x.startsAt, status: x.status }))))`)).find((x) => new Date(x.start).toISOString() === startIso);
  const second = await api(customer, "POST", "/api/v1/customers/me/table-bookings", { startsAt: startIso, partySize: 6, seatingArea: null, guestName: "Test Guest", occasion: null, specialRequest: null });
  // The same customer asking again for the same time must not create a second booking or hold a second table.
  const held = db(`SELECT (SELECT count(*) FROM table_bookings) || '|' || (SELECT count(*) FROM table_booking_tables)`);
  if (admin.status !== 200 || admin.body?.data?.status !== "CONFIRMED" || !onBoard || atThatTime?.status !== "FULL" || !others.some((x) => x.status === "AVAILABLE") || small?.status !== "AVAILABLE" || second.status !== 200 || second.body?.data?.bookingNumber !== number || held !== "1|1")
    fail(`admin and blocking: admin ${admin.status}/${admin.body?.data?.status}, on board ${onBoard}, that time for 6 ${atThatTime?.status}, other times free ${others.some((x) => x.status === "AVAILABLE")}, 2 guests then ${small?.status}, repeat booking ${second.status} #${second.body?.data?.bookingNumber}, database ${held}`);
  else pass(`step 16: booking #${number} appears in the admin; that time is now FULL for 6 guests, other times that day are still free, 2 guests can still book it (T1), and pressing Confirm again for the same time returns the same booking #${second.body?.data?.bookingNumber} instead of making a second one (database: 1 booking, 1 table held)`);
} finally {
  await staff.close(); await customer.close();
  // ---------- put the test database back as it was ----------
  try {
    db(`DELETE FROM table_bookings WHERE guest_phone_e164 = '+91${PHONE}' OR id IN (SELECT booking_id FROM table_booking_tables WHERE table_id IN (SELECT id FROM restaurant_tables WHERE code IN ('T1','T2','T3')))`);
    db("DELETE FROM restaurant_tables WHERE code IN ('T1','T2','T3')");
    db("DELETE FROM business_hours WHERE service = 'TABLE_BOOKING'");
    db(`UPDATE restaurant_settings SET ${SETTING_COLUMNS.map((col, i) => `${col} = ${before[i] === "NULL" ? "NULL" : col === "table_booking_enabled" ? before[i] : Number(before[i])}`).join(", ")}`);
    const left = db("SELECT (SELECT count(*) FROM restaurant_tables) || ' tables, ' || (SELECT count(*) FROM table_bookings) || ' bookings, ' || (SELECT count(*) FROM business_hours WHERE service = 'TABLE_BOOKING') || ' booking-hours windows'");
    console.log("clean-up: the test database is back to " + left);
  } catch (e) { fail("clean-up failed: " + e.message); }
}
console.log(`\n${passed} steps passed, ${problems.length} problem(s); screenshots in docs/design/screenshots/table-integration`);
process.exit(problems.length ? 1 : 0);
