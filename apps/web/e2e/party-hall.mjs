// Phase 8 party hall enquiries in real browsers (customer + staff in separate browser profiles):
// unchanged "opens soon" page while unconfigured → temporary hall setup → values carried over from
// Book a Table → package estimate → OTP login keeps the form → enquiry page → staff quotation (shown
// to the customer) → date hold (slot unavailable to others) → partial advance (confirm disabled) →
// full advance → confirmed → a second enquiry marked lost → kitchen staff kept out; mobile layouts.
//
// Requires: web on :3000, API on :8080 (local profile; development SMS writes OTPs to its log),
// docker compose postgres + redis. Every temporary row is removed and the previous hall settings
// are restored exactly afterwards.
//
// Usage: node e2e/party-hall.mjs <api-log-path> [screenshot-dir]
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, psql, restoreHallSetup, seedHallSetup, seedStaff } from "./fixtures.mjs";

const [apiLog, outDir = mkdtempSync(join(tmpdir(), "cg-hall-"))] = process.argv.slice(2);
if (!apiLog) throw new Error("Usage: node e2e/party-hall.mjs <api-log-path> [screenshot-dir]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const PHONE = "95" + String(Date.now()).slice(-8);
const PHONES = ["+91" + PHONE];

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
    mustClick: async (selector, label, scope) => { if (!(await click(selector, label, scope))) throw new Error(`No enabled visible ${selector} "${label}"`); },
    hydrated: (selector) => page.waitFor(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "hydration of " + selector),
    typeInto: async (selector, value) => {
      await page.eval(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select?.(); })()`);
      await page.send("Input.insertText", { text: value });
    },
    /** Sets a React-controlled select / date input by its label text. */
    setByLabel: (label, value) => page.eval(`(() => {
      const l = [...document.querySelectorAll('label')].find(x => x.textContent.trim().startsWith(${JSON.stringify(label)}) && x.getClientRects().length);
      const el = l && (document.getElementById(l.htmlFor) ?? l.querySelector('input,select,textarea'));
      if (!el) return false;
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`),
  };
}

const istDate = (days) => `new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + ${days} * 86400000))`;

let customer, staff, before;
try {
  customer = await launch(9345);
  const c = helpers(customer);
  await customer.viewport(1440, 900);
  const day = await customer.eval(istDate(10));
  const dinner = new Date(`${day}T19:00:00+05:30`).toISOString().replace(".000Z", "Z");

  // ---------- Unchanged while not configured ----------
  if (psql("SELECT count(*) FROM business_hours WHERE service = 'PARTY_HALL'").trim() === "0") {
    await customer.go(BASE + "/party-hall", 2500);
    await customer.waitFor(all(has("Party hall enquiries open soon"), has("Contact us")), "closed state");
    await sleep(800);
    if (await customer.eval(has("Send Enquiry"))) throw new Error("form must not appear while unconfigured");
    await c.shot("01-party-hall-closed");
    pass("unconfigured: the existing 'Party hall enquiries open soon' page and Contact link are unchanged; no form");
  }

  before = seedHallSetup();
  seedStaff();
  pass("seeded a temporary hall setup (20–100 guests, lunch and dinner slots, 48 h holds, 25 % advance, 'E2E Silver' ₹500/person) and temporary staff");

  // ---------- Form with values carried over from Book a Table ----------
  await customer.go(`${BASE}/party-hall?date=${day}&guests=45`, 3000);
  await customer.waitFor(all(has("About the hall"), has("E2E Silver"), has("Send Enquiry")), "open party hall page");
  await c.hydrated("input[type=date]");
  await customer.waitFor(all(`document.querySelector('input[type=date]').value === '${day}'`, `document.querySelector('input[inputmode=numeric][type=number]')?.value === '45'`), "date and guests carried over");
  await customer.waitFor(`[...document.querySelectorAll('select option')].some(o => o.value === '${dinner}')`, "slots for the date");
  await c.mustClick("button", "Select");
  await customer.waitFor(all(has("Not a quotation"), has("₹22,500")), "estimate 45 × ₹500");
  if (!(await c.setByLabel("Time slot", dinner))) throw new Error("time slot select not found");
  await c.typeInto("input[autocomplete=name]", "Asha Test");
  await c.shot("02-party-hall-form", true);
  pass(`Book a Table handoff values (date ${day}, 45 guests) prefilled; package estimate ₹22,500 labelled "Not a quotation"`);

  await c.mustClick("button", "Send Enquiry");
  await customer.waitFor(`location.pathname === '/login' && location.search.includes('next=%2Fparty-hall')`, "OTP login");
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
  await customer.waitFor(`location.pathname === '/party-hall'`, "back to party hall");
  await customer.waitFor(all(`document.querySelector('input[autocomplete=name]')?.value === 'Asha Test'`, has("Verified via OTP at login"), has("₹22,500")), "form restored after login");
  await customer.waitFor(`document.querySelectorAll('select option').length > 1`, "slots reloaded");
  await sleep(400);
  await c.mustClick("button", "Send Enquiry");
  await customer.waitFor(`location.pathname.startsWith('/party-hall/enquiries/')`, "enquiry page");
  await customer.waitFor(has("We’ve got your enquiry"), "enquiry sent");
  const n1 = Number(await customer.eval("location.pathname.split('/').pop()"));
  if (await customer.eval(`/within \\d|minutes|SMS sent|WhatsApp sent/i.test(document.body.innerText)`)) throw new Error("must not promise a response time or claim a message");
  await c.shot("03-enquiry-sent-desktop", true);
  const row = psql(`SELECT status || '|' || contact_phone_e164 || '|' || guest_count FROM party_hall_bookings WHERE enquiry_number = ${n1}`).trim();
  if (row !== `REQUESTED|+91${PHONE}|45`) throw new Error("unexpected enquiry " + row);
  pass(`OTP login kept the form; enquiry #${n1} saved as New with the verified phone; no response time or message promised`);

  // Second enquiry (lunch) to be marked lost later.
  await customer.go(`${BASE}/party-hall?date=${day}&guests=30`, 3000);
  await customer.waitFor(has("Send Enquiry"), "form again");
  await c.hydrated("input[type=date]");
  await customer.waitFor(`document.querySelectorAll('select option').length > 1`, "slots");
  const lunch = new Date(`${day}T12:00:00+05:30`).toISOString().replace(".000Z", "Z");
  await c.setByLabel("Time slot", lunch);
  await c.mustClick("button", "Send Enquiry");
  await customer.waitFor(`location.pathname.startsWith('/party-hall/enquiries/')`, "second enquiry page");
  const n2 = Number(await customer.eval("location.pathname.split('/').pop()"));

  // ---------- Staff pipeline ----------
  staff = await launch(9347);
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
  await staff.go(BASE + "/admin/party-hall", 2500);
  await staff.waitFor(all(has(`#${n1}`), has(`#${n2}`)), "enquiries listed");
  await s.mustClick("button", "New");
  await staff.waitFor(has(`#${n1}`), "new filter");
  await staff.eval(`[...document.querySelectorAll('tr')].find(r => r.innerText.includes('#${n1}')).querySelector('button').click()`);
  await staff.waitFor(all(has(`Enquiry #${n1}`), has("Send quotation")), "detail panel");
  const wa = await staff.eval(`[...document.querySelectorAll('a')].find(a => a.innerText.includes('WhatsApp'))?.href ?? ''`);
  if (!wa.startsWith(`https://wa.me/91${PHONE}`)) throw new Error("WhatsApp click-to-chat link expected, got " + wa);
  await s.mustClick("button", "Send quotation");
  await staff.waitFor(`!!document.querySelector('dialog[open]')`, "quote dialog");
  await sleep(300);
  await s.setByLabel("Quoted total", "40000");
  await staff.waitFor(has("Use rule amount (₹10,000)"), "advance rule suggestion");
  await s.mustClick("dialog[open] button", "Use rule amount");
  await s.setByLabel("Note", "Includes stage decor");
  await s.shot("04-admin-quote-dialog");
  await s.mustClick("dialog[open] button", "Save quotation");
  await staff.waitFor(all(has("Quotation saved."), has("Quoted total")), "quoted");
  pass(`quotation ₹40,000 with the 25 % rule advance ₹10,000 saved; WhatsApp is a click-to-chat link for the staff member to send`);

  await customer.go(`${BASE}/party-hall/enquiries/${n1}`, 2500);
  await customer.waitFor(all(has("Your quotation is ready"), has("₹40,000"), has("₹10,000"), has("Includes stage decor")), "customer sees quotation");
  pass("customer sees the quotation (total, advance to confirm, note) on the enquiry page");

  await s.mustClick("button", "Customer accepted – hold date");
  await staff.waitFor(all(has("Date held for 48 hours"), has("released automatically")), "held");
  const slotFree = await customer.eval(`fetch('${API}/api/v1/public/party-hall/availability?date=${day}').then(r => r.json()).then(j => j.data.slots.map(x => x.available))`);
  if (JSON.stringify(slotFree) !== "[true,false]") throw new Error("held dinner slot should be unavailable: " + JSON.stringify(slotFree));
  pass("date held for 48 hours (expiry shown to staff); the dinner slot is unavailable to other customers");

  await s.mustClick("button", "Record payment");
  await staff.waitFor(`!!document.querySelector('dialog[open]')`, "payment dialog");
  await sleep(300);
  await s.setByLabel("Amount", "4000");
  await s.mustClick("dialog[open] button", "Record payment");
  await staff.waitFor(all(has("Payment recorded."), has("₹6,000 still due")), "partial advance");
  if (await staff.eval(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Mark as confirmed') && !b.disabled)`)) throw new Error("confirm must stay disabled until the full advance");
  await s.shot("05-admin-partial-advance", true);
  await s.mustClick("button", "Record payment");
  await staff.waitFor(`!!document.querySelector('dialog[open]')`, "payment dialog 2");
  await sleep(300);
  await s.setByLabel("Method", "UPI_MANUAL");
  await s.setByLabel("Amount", "6000");
  await s.setByLabel("Receipt / reference", `E2E-UPI-${PHONE}`);
  await s.mustClick("dialog[open] button", "Record payment");
  await staff.waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Mark as confirmed') && !b.disabled)`, "confirm enabled");
  await s.mustClick("button", "Mark as confirmed");
  await staff.waitFor(has(`Enquiry #${n1} confirmed.`), "confirmed");
  const confirmed = psql(`SELECT status || '|' || advance_paid_amount FROM party_hall_bookings WHERE enquiry_number = ${n1}`).trim();
  if (confirmed !== "CONFIRMED|10000.00") throw new Error("unexpected " + confirmed);
  await staff.waitFor(all(has("Cancel booking"), has("Mark as confirmed") + " === false"), "panel shows the confirmed booking");
  await s.shot("06-admin-confirmed", true);
  pass(`advance ₹4,000 cash kept "Mark as confirmed" disabled (₹6,000 due); ₹6,000 UPI with reference completed it; #${n1} confirmed`);

  await customer.go(`${BASE}/party-hall/enquiries/${n1}`, 2500);
  await customer.waitFor(has("Your event is booked!"), "customer confirmed");
  await c.shot("07-enquiry-confirmed", true);

  await s.mustClick("button", "All");
  await staff.waitFor(has(`#${n2}`), "second enquiry");
  await staff.eval(`[...document.querySelectorAll('tr')].find(r => r.innerText.includes('#${n2}')).querySelector('button').click()`);
  await staff.waitFor(has(`Enquiry #${n2}`), "second detail");
  await s.mustClick("button", "Mark as lost");
  await staff.waitFor(`!!document.querySelector('dialog[open]')`, "lost dialog");
  await sleep(300);
  await s.setByLabel("Reason", "Date not suitable for the customer");
  await s.mustClick("dialog[open] button", "Mark as lost");
  await staff.waitFor(has("Marked as lost."), "lost");
  await s.mustClick("button", "Lost");
  await staff.waitFor(has(`#${n2}`), "lost filter");
  await s.shot("08-admin-lost-filter");
  pass(`enquiry #${n2} marked lost with a reason and listed under Lost`);

  await s.mustClick("button", "Hall setup");
  await staff.waitFor(all(has("Only the owner can change the hall setup"), has("E2E Silver")), "read-only setup for manager");
  await s.shot("09-admin-hall-setup-manager", true);
  await staff.eval(`document.querySelector('dialog[open]')?.close()`);
  pass("hall setup is read-only for managers (owner only)");

  await staff.viewport(390, 844);
  await staff.go(BASE + "/admin/party-hall", 2500);
  await staff.waitFor(has(`#${n1}`), "mobile admin");
  await sleep(500);
  await s.shot("10-admin-party-hall-mobile", true);
  await staff.viewport(1440, 900);

  await staff.eval(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } })`);
  await staffLogin(E2E_KITCHEN);
  const nav = await staff.eval(`[...document.querySelectorAll('nav a')].map(a => a.innerText.trim())`);
  if (nav.some((t) => t.includes("Party hall"))) throw new Error("kitchen sidebar shows Party hall");
  await staff.go(BASE + "/admin/party-hall", 2500);
  await staff.waitFor(`location.pathname === '/unauthorized'`, "kitchen redirected");
  const code = await staff.eval(`fetch('${API}/api/v1/admin/party-hall/enquiries', { credentials: 'include' }).then(r => r.status)`);
  if (code !== 403) throw new Error("kitchen API should be 403, got " + code);
  pass("kitchen staff: no Party hall in the menu, page redirects to /unauthorized, API answers 403");

  // ---------- Mobile customer ----------
  await customer.viewport(390, 844);
  await customer.go(BASE + "/party-hall", 3000);
  await customer.waitFor(has("Send Enquiry"), "mobile form");
  await sleep(500);
  await c.shot("11-party-hall-mobile", true);
  if (await customer.eval("document.documentElement.scrollWidth > window.innerWidth")) throw new Error("horizontal overflow on mobile party hall page");
  await customer.go(`${BASE}/party-hall/enquiries/${n1}`, 2500);
  await customer.waitFor(has("Your event is booked!"), "mobile enquiry");
  await c.shot("12-enquiry-mobile", true);
  await customer.go(BASE + "/account/bookings", 2500);
  await customer.waitFor(`!!document.querySelector('a[href="/party-hall/enquiries/${n1}"]')`, "account links to enquiry");
  pass("mobile: party hall form and enquiry page without horizontal scroll; account bookings link to each enquiry");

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
  // Hall rows first: manual payments must keep the staff member who recorded them (ck_bp_manual_received).
  try { restoreHallSetup(before, PHONES); } catch (e) { console.error("hall cleanup failed: " + e.message); }
  try { cleanupStaff(); } catch (e) { console.error("staff cleanup failed: " + e.message); }
  console.log("cleaned up E2E enquiries, payments, packages, slots and staff; hall settings restored");
}
console.log(process.exitCode ? `${results.length} checks passed before the failure` : `${results.length} checks passed; screenshots in ${outDir}`);
