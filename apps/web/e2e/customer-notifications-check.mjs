// Customer notifications in a real browser, on the DEMO database only.
//   node e2e/customer-notifications-check.mjs <api log>      (site on :3000, API on a *_demo database, local profile)
//
// Safety:
//   - Refuses to run unless the API is connected only to a database whose name ends in "_demo".
//   - Signs in as an existing demo customer by OTP (read from the development SMS log) and as the Owner with the
//     credentials in .env; neither is printed.
//   - What it changes in the demo database: the customer's "Special offers" switch (put back at the end), one
//     test announcement sent by the Owner (it reaches only that opted-in customer), and that one notification
//     being read and cleared. It places no order, booking, enquiry or payment.
//
// It checks: the bell and badge in the header; the badge rising without a refresh after the Owner sends an
// announcement; the panel on desktop and as a sheet on a phone; My Account → Notifications (filters, read all,
// clear); the preferences card; the admin cards; no sideways scroll at 320–1440px; an accessibility scan.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const BASE = process.env.WEB_URL || "http://localhost:3000";
const PHONE = process.env.DEMO_CUSTOMER_PHONE || "9876543211";
const apiLog = process.argv[2];
if (!apiLog) { console.error("Usage: node e2e/customer-notifications-check.mjs <api log>"); process.exit(1); }
const OUT = join(ROOT, "docs", "design", "screenshots", "customer-notifications"); mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const dbs = execFileSync("docker", ["exec", "-i", "caffino-grand-postgres-1", "sh", "-c", `psql -U "$POSTGRES_USER" -d postgres -At`],
  { input: "SELECT datname FROM pg_stat_activity WHERE datname LIKE 'caffino%' AND application_name NOT LIKE 'psql%' GROUP BY datname;", encoding: "utf8" }).split(/\s+/).filter(Boolean);
if (!dbs.length || dbs.some((d) => !d.endsWith("_demo"))) { console.error(`Refusing to run: the API must be connected only to a *_demo database (found: ${dbs.join(", ") || "none"}).`); process.exit(1); }
const env = Object.fromEntries(readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));

const TITLE = "Notification screens check " + new Date().toISOString().slice(11, 19);
const problems = []; let passed = 0;
const problem = (m) => { problems.push(m); console.log("PROBLEM " + m); };
const pass = (m) => { passed++; console.log("PASS " + m); };

const tools = (page) => {
  const ev = (e) => page.eval(e);
  const hydrated = (sel) => page.waitFor(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps')); })()`, "form ready", 60000);
  const type = async (sel, value) => { await ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.select?.(); })()`); await page.send("Input.insertText", { text: value }); };
  const click = (sel, text) => ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length).find((e) => (e.getAttribute('aria-label') ?? e.textContent).trim().startsWith(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`);
  const has = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
  const overflow = () => ev("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  const shot = async (name, full = false) => writeFileSync(join(OUT, name + ".png"), await page.screenshot(full));
  return { ev, hydrated, type, click, has, overflow, shot };
};
const BELL = `document.querySelector('header button[aria-label^="Notifications,"]')`;
const unreadOf = (label) => Number((label || "").match(/(\d+) unread/)?.[1] ?? -1);
const toggle = (name) => `[...document.querySelectorAll('[role=switch]')].find((s) => document.getElementById(s.getAttribute('aria-labelledby'))?.textContent === ${JSON.stringify(name)})`;

const customer = await launch(9401); const c = tools(customer);
let staff = null; let optedInByThisRun = false;
try {
  // ---------- customer signs in ----------
  await customer.viewport(1440, 900);
  await customer.go(BASE + "/login", 2500); await c.hydrated("#phone");
  const logStart = statSync(apiLog).size;
  await c.type("#phone", PHONE);
  await c.click("button", "Send OTP");
  await customer.waitFor(c.has("Enter the OTP"), "OTP step", 30000);
  let otp; for (let i = 0; i < 60 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) throw new Error("OTP not found in the development log");
  await c.type('input[aria-label="Digit 1 of 6"]', otp);
  await c.click("button", "Verify");
  await customer.waitFor(`location.pathname !== '/login'`, "customer signed in", 30000);
  await customer.go(BASE + "/", 3000);
  await customer.waitFor(`!!${BELL}`, "bell in the header", 60000);
  pass("a signed-in customer has a notification bell in the header");

  // ---------- preferences: opt in to special offers ----------
  await customer.go(BASE + "/account/settings", 3000);
  await customer.waitFor(`!!${toggle("Special offers")}`, "preferences card", 60000); await sleep(500);
  const prefs = JSON.parse(await c.ev(`JSON.stringify({ switches: document.querySelectorAll('section [role=switch]').length, offers: ${toggle("Special offers")}.getAttribute('aria-checked'), order: ${toggle("Order confirmation")}.getAttribute('aria-checked'), reminders: ${toggle("Booking reminders")}.disabled, channels: [...document.querySelectorAll('[aria-labelledby="pref-channels"] li')].map((l) => l.innerText.replace(/\\n/g, ' | ')) })`));
  if (prefs.order !== "true" || !prefs.reminders || prefs.channels.filter((x) => /Not available$/.test(x)).length !== 3) problem("preferences card: " + JSON.stringify(prefs));
  else pass(`preferences: order updates on, booking reminders marked not available, channels: ${prefs.channels.join(" ; ")}`);
  await c.shot("1440-account-preferences", true);
  if (prefs.offers !== "true") {
    await c.ev(`${toggle("Special offers")}.click()`); await sleep(300);
    await c.click("button", "Save notification settings");
    await customer.waitFor(c.has("Notification settings saved."), "preferences saved", 20000);
    optedInByThisRun = true;
    pass("the customer switched Special offers on and saved (it was off, as promotional kinds are by default)");
  } else pass("the customer already had Special offers on");

  // ---------- the customer waits on the homepage; the Owner sends an announcement ----------
  await customer.go(BASE + "/", 3000); await customer.waitFor(`!!${BELL}`, "bell", 60000); await sleep(2500);
  const before = unreadOf(await c.ev(`${BELL}.getAttribute('aria-label')`));

  staff = await launch(9402); const s = tools(staff);
  await staff.viewport(1440, 900);
  await staff.go(BASE + "/admin/login", 2500); await s.hydrated("#email");
  await s.type("#email", env.BOOTSTRAP_OWNER_EMAIL); await s.type("#password", env.BOOTSTRAP_OWNER_PASSWORD);
  await s.click("button", "Sign in");
  await staff.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "Owner signed in", 30000);
  await staff.go(BASE + "/admin/settings", 2500);
  await staff.waitFor(`!!document.querySelector('[aria-label="Settings sections"]')`, "settings", 60000);
  await s.ev(`[...document.querySelectorAll('[aria-label="Settings sections"] button')].find((b) => b.textContent.trim() === 'Notifications').click()`);
  await staff.waitFor(`[...document.querySelectorAll('#settings-section h3')].some((h) => h.textContent === 'Send an offer or announcement') && document.querySelectorAll('#settings-section [role=switch]').length >= 4`, "customer notification cards", 60000); await sleep(600);
  const admin = JSON.parse(await s.ev(`(() => { const card = [...document.querySelectorAll('#settings-section section')].find((x) => x.querySelector('h3')?.textContent === 'Customer notifications'); const send = [...document.querySelectorAll('#settings-section section')].find((x) => x.querySelector('h3')?.textContent === 'Send an offer or announcement');
    return JSON.stringify({ topics: [...card.querySelectorAll('[role=switch]')].map((x) => x.getAttribute('aria-checked')), channels: [...card.querySelectorAll('dl > div')].map((d) => d.querySelector('dd').innerText.trim()), audience: [...send.querySelectorAll('[aria-live]')].map((x) => x.innerText).find((x) => /opted in/.test(x)) ?? '', overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, textboxes: card.querySelectorAll('input:not([type=checkbox]), textarea').length }); })()`));
  if (admin.topics.length !== 4 || admin.channels.join() !== "Available,Unavailable,Unavailable,Unavailable" || admin.overflow > 1 || admin.textboxes) problem("admin card: " + JSON.stringify(admin));
  else pass(`admin: four customer switches (${admin.topics.join(", ")}), channels ${admin.channels.join(" / ")}, no key field; audience line: "${admin.audience}"`);
  await s.shot("1440-admin-customer-notifications", true);
  await s.type('#settings-section input[maxlength="120"]', TITLE);
  await s.type('#settings-section textarea[maxlength="500"]', "This is a test message sent while checking the notification screens. Please ignore it.");
  await s.type('#settings-section input[maxlength="200"]', "/menu");
  await s.click("#settings-section button", "Review and send");
  await staff.waitFor(`!!document.querySelector('dialog[open]')`, "confirmation", 15000); await sleep(400);
  const asked = await s.ev(`document.querySelector('dialog[open]').innerText.replace(/\\s+/g, ' ')`);
  await s.shot("1440-admin-send-confirmation");
  await s.click("dialog[open] button", "Send now");
  await staff.waitFor(`[...document.querySelectorAll('[role=status]')].some((x) => /^Sent to \\d+ customer/.test(x.textContent.trim()))`, "sent", 20000);
  const sent = await s.ev(`[...document.querySelectorAll('[role=status]')].map((x) => x.textContent.trim()).find((x) => x.startsWith('Sent to'))`);
  pass(`the Owner sent an announcement after a confirmation ("${asked.slice(0, 60)}…"): ${sent}`);
  await staff.close(); staff = null;

  // ---------- the badge rises without a refresh ----------
  const t0 = Date.now();
  await customer.waitFor(`(${BELL}.getAttribute('aria-label').match(/(\\d+) unread/) || [])[1] > ${before}`, "badge to rise without a refresh", 50000);
  const after = unreadOf(await c.ev(`${BELL}.getAttribute('aria-label')`));
  const rang = await c.ev(`!!${BELL}.querySelector('.bell-ring')`);
  pass(`the badge went from ${before} to ${after} in ${Math.round((Date.now() - t0) / 1000)}s with no refresh${rang ? ", and the bell rang" : ""}`);
  if (!rang) problem("the bell did not ring when the notification arrived");

  // ---------- the panel on desktop ----------
  await c.ev(`${BELL}.click()`);
  await customer.waitFor(`!!document.querySelector('[role=dialog][aria-label="Notifications"] li')`, "panel", 20000); await sleep(600);
  const panel = JSON.parse(await c.ev(`(() => { const p = document.querySelector('[role=dialog][aria-label="Notifications"]'); const r = p.getBoundingClientRect(); const first = p.querySelector('li');
    return JSON.stringify({ title: first.querySelector('a, span.font-semibold')?.textContent, href: first.querySelector('a')?.getAttribute('href'), isNew: first.innerText.includes('New'), time: first.querySelector('time')?.textContent, w: Math.round(r.width), inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, underBell: Math.abs(r.right - ${BELL}.getBoundingClientRect().right) < 4, hasAll: !!p.querySelector('a[href="/account/notifications"]'), filters: [...p.querySelectorAll('[role=group] button')].map((b) => b.textContent), heading: p.querySelector('h2').textContent }); })()`));
  if (panel.title !== TITLE || panel.href !== "/menu" || !panel.isNew || !panel.inside || !panel.underBell || !panel.hasAll || panel.filters.join() !== "All,Unread") problem("desktop panel: " + JSON.stringify(panel));
  else pass(`desktop panel (${panel.w}px, under the bell): newest is the announcement, marked New, "${panel.time}", links to /menu; All / Unread; View all`);
  await c.shot("1440-panel");
  if (!(await c.ev("!!window.axe"))) await c.ev(AXE + ";true");
  const ax1 = await c.ev(`axe.run(document.querySelector('header'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((x) => x.id + ' (' + x.impact + ' x' + x.nodes.length + '): ' + x.nodes[0].target.join(' ')))`);
  for (const x of ax1) problem("axe header with the panel open: " + x);
  await customer.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(400);
  if (await c.ev(`!!document.querySelector('[role=dialog][aria-label="Notifications"]')`)) problem("Escape did not close the panel"); else pass("Escape closes the panel");

  // ---------- phones: header and sheet ----------
  for (const w of [320, 375, 430]) {
    await customer.viewport(w, 780); await customer.go(BASE + "/", 3000); await customer.waitFor(`!!${BELL}`, "bell", 60000); await sleep(1500);
    const head = JSON.parse(await c.ev(`(() => { const h = document.querySelector('header'); const icons = [...h.querySelectorAll('button, a')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()); const overlap = icons.some((a, i) => icons.some((b, j) => j > i && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1 && !(a.width > 60 && b.width > 60)));
      return JSON.stringify({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, bell: Math.round(${BELL}.getBoundingClientRect().width), overlap }); })()`));
    await c.ev(`${BELL}.click()`);
    await customer.waitFor(`!!document.querySelector('[role=dialog][aria-label="Notifications"] li')`, "sheet", 20000); await sleep(500);
    const sheet = JSON.parse(await c.ev(`(() => { const r = document.querySelector('[role=dialog][aria-label="Notifications"]').getBoundingClientRect(); const hb = document.querySelector('header').getBoundingClientRect().bottom; return JSON.stringify({ left: Math.round(r.left), right: Math.round(innerWidth - r.right), top: Math.round(r.top), headerBottom: Math.round(hb), bottom: Math.round(innerHeight - r.bottom), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }); })()`));
    if (head.overflow > 1 || head.overlap || head.bell < 40 || sheet.overflow > 1 || sheet.left < 0 || sheet.right < 0 || sheet.bottom < 0 || sheet.top < sheet.headerBottom - 2) problem(`${w}px header / sheet: ${JSON.stringify(head)} ${JSON.stringify(sheet)}`);
    else pass(`${w}px: bell fits in the header with no overlap or sideways scroll; the sheet sits under the header, ${sheet.left}px from each side`);
    if (w !== 430) await c.shot(`${w}-panel`);
    await c.ev(`${BELL}.click()`); await sleep(300);
  }

  // ---------- My Account → Notifications ----------
  for (const w of [1440, 375]) {
    await customer.viewport(w, 900); await customer.go(BASE + "/account/notifications", 3000);
    await customer.waitFor(`!!document.querySelector('.notification-item')`, "notifications page", 60000); await sleep(900);
    const pg = JSON.parse(await c.ev(`JSON.stringify({ heading: [...document.querySelectorAll('h2')].some((h) => h.textContent === 'Notifications'), filters: [...document.querySelectorAll('[aria-label="Filter notifications"] button')].map((b) => b.textContent.trim()), first: document.querySelector('.notification-item a, .notification-item span.font-semibold')?.textContent, footer: !!document.querySelector('footer'), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, nav: [...document.querySelectorAll('nav[aria-label="Account"] a')].map((a) => a.textContent.trim()) })`));
    if (!pg.heading || pg.filters.join() !== "All,Unread,Order updates,Booking updates,Offers" || pg.first !== TITLE || pg.footer || pg.overflow > 1 || (w >= 1024 && !pg.nav.includes("Notifications"))) problem(`${w}px notifications page: ${JSON.stringify(pg)}`);
    else pass(`${w}px My Account → Notifications: five filters, newest first, no website footer, no sideways scroll${w >= 1024 ? ", in the account navigation" : ""}`);
    await c.shot(`${w}-account-notifications`, w < 1024);
    if (w === 1440) {
      if (!(await c.ev("!!window.axe"))) await c.ev(AXE + ";true");
      const ax = await c.ev(`axe.run(document.querySelector('main'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((x) => x.id + ' (' + x.impact + ' x' + x.nodes.length + '): ' + x.nodes[0].target.join(' ')))`);
      for (const x of ax) problem("axe notifications page: " + x);
      if (!ax.length && !ax1.length) pass("accessibility scan (WCAG A/AA) of the header with the panel open and the Notifications page: no violations");
    }
  }
  // filter, read all, clear
  await c.click('[aria-label="Filter notifications"] button', "Offers"); await sleep(1500);
  const offers = await c.ev(`[...document.querySelectorAll('.notification-item')].map((x) => x.querySelector('a, span.font-semibold')?.textContent)`);
  await c.click("button", "Mark all as read");
  await customer.waitFor(c.has("All notifications marked as read."), "read all", 20000); await sleep(400);
  const allRead = await c.ev(`!document.querySelector('.notification-item')?.innerText.includes('New') && document.body.innerText.includes('All read')`);
  await c.click("button", "Clear notification: " + TITLE);
  await customer.waitFor(`![...document.querySelectorAll('.notification-item')].some((x) => x.innerText.includes(${JSON.stringify(TITLE)}))`, "cleared", 20000);
  if (!offers.includes(TITLE) || !allRead) problem(`filter / read all: offers ${JSON.stringify(offers)}, all read ${allRead}`);
  else pass("the Offers filter shows the announcement; Mark all as read clears the unread marks; clearing removes it from the list");
  // Anything an earlier, interrupted run of this check left behind is cleared too.
  for (let i = 0; i < 5 && await c.click("button", "Clear notification: Notification screens check"); i++) await sleep(1200);
} finally {
  // ---------- put the customer's switch back ----------
  try {
    if (optedInByThisRun) {
      await customer.viewport(1440, 900); await customer.go(BASE + "/account/settings", 3000);
      await customer.waitFor(`!!${toggle("Special offers")}`, "preferences card", 60000); await sleep(500);
      if ((await c.ev(`${toggle("Special offers")}.getAttribute('aria-checked')`)) === "true") {
        await c.ev(`${toggle("Special offers")}.click()`); await sleep(300);
        await c.click("button", "Save notification settings");
        await customer.waitFor(c.has("Notification settings saved."), "restored", 20000);
      }
      await customer.go(BASE + "/account/settings", 3000); await customer.waitFor(`!!${toggle("Special offers")}`, "preferences card", 60000); await sleep(500);
      const back = await c.ev(`${toggle("Special offers")}.getAttribute('aria-checked')`);
      if (back === "false") pass("the customer's Special offers switch is off again, confirmed after a reload"); else problem("the Special offers switch was NOT restored (still on)");
    }
  } catch (e) { problem("restoring the customer's switch failed: " + e.message); }
  if (staff) await staff.close();
  await customer.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problem(s); screenshots in docs/design/screenshots/customer-notifications`);
process.exit(problems.length ? 1 : 0);
