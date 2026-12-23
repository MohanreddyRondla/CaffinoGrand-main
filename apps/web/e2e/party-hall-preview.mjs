// Visual, layout and accessibility check of the Party Hall enquiry page without a login and without writing anything.
// Part 1 answers the hall configuration, availability and the customer's own calls inside the browser with obvious
// test data, so every state can be shown (one package, several packages, no free slot, signed in).
// Part 2 loads the page with the real published configuration (public GET requests only) for two screenshots.
// Every non-GET request to these paths is blocked, so no enquiry can be sent.
//
// Usage: node e2e/party-hall-preview.mjs [screenshot-dir]      (needs the web app on http://localhost:3000)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/party-hall-redesign";
mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const iso = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + offset * 86_400_000));
const DAY = iso(10); const EMPTY_DAY = iso(11);
const pkg = (id, name, price, minGuests, inclusions) => ({ id, name, description: `Test description for the ${name} package.`, inclusions, pricePerPerson: price, minGuests, active: true, sortOrder: 1 });
const PACKAGES = [pkg("p1", "Test Silver", "450.00", null, ["Test inclusion one", "Test inclusion two"]), pkg("p2", "Test Gold", "650.00", 20, ["Test inclusion one", "Test inclusion two", "Test inclusion three"]), pkg("p3", "Test Platinum", "900.00", 30, ["Test inclusion one"])];
const info = (packages) => ({ open: true, name: "Party Hall", description: "Test description of the hall, used only for this layout check.", minGuests: null, maxGuests: 40, packages,
  slots: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, opensAt: "12:00:00", closesAt: "16:00:00", closesNextDay: false })).concat([5, 6].map((d) => ({ dayOfWeek: d, opensAt: "19:00:00", closesAt: "23:00:00", closesNextDay: false }))),
  minNoticeDays: 3, earliestDate: iso(3), advanceType: "PERCENT", advanceValue: "25.00", cancellationPolicy: "Test policy text: the advance is refundable up to 7 days before the event." });
const PROFILE = { id: "preview", phone: "+919000000001", fullName: "Test Customer", email: "test.customer@example.com", vehicleNumber: null, vehicleDescription: null, memberSince: "2026-01-15T10:00:00Z" };
let mode = { stub: true, packages: PACKAGES.slice(0, 1), signedIn: false };

let passed = 0; const problems = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

const page = await launch(9353);
await page.send("Fetch.enable", { patterns: ["*/api/v1/public/party-hall*", "*/api/v1/auth/customer/me*", "*/api/v1/customers/me*"].map((urlPattern) => ({ urlPattern })) });
page.on("Fetch.requestPaused", ({ requestId, request }) => {
  const url = new URL(request.url);
  const headers = [{ name: "Access-Control-Allow-Origin", value: BASE }, { name: "Access-Control-Allow-Credentials", value: "true" }, { name: "Content-Type", value: "application/json" }];
  const reply = (code, json) => page.send("Fetch.fulfillRequest", { requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(JSON.stringify({ ...json, timestamp: new Date().toISOString() })).toString("base64") });
  if (request.method !== "GET") return page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }); // nothing is ever written
  if (url.pathname.startsWith("/api/v1/public/party-hall")) {
    if (!mode.stub) return page.send("Fetch.continueRequest", { requestId }); // the real published configuration (read-only)
    if (url.pathname.endsWith("/availability")) {
      const d = url.searchParams.get("date");
      const at = (h) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00+05:30`).toISOString();
      return reply(200, { success: true, data: { date: d, slots: d === EMPTY_DAY ? [] : [{ startsAt: at(12), endsAt: at(16), available: true }, { startsAt: at(19), endsAt: at(23), available: false }] } });
    }
    return reply(200, { success: true, data: info(mode.packages) });
  }
  if (!mode.signedIn) return reply(401, { success: false, error: { code: "UNAUTHENTICATED", message: "Log in" } });
  if (url.pathname === "/api/v1/auth/customer/me") return reply(200, { success: true, data: { fullName: PROFILE.fullName } });
  if (url.pathname === "/api/v1/customers/me") return reply(200, { success: true, data: PROFILE });
  return page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
});

const ev = (e) => page.eval(e);
const BAR = `document.querySelector('[data-sticky-actions]')`;
const shot = async (name, scrollTo) => {
  await ev(scrollTo ? `document.querySelector(${JSON.stringify(scrollTo)}).scrollIntoView({ block: 'center' })` : `window.scrollTo(0, 0)`);
  await sleep(350);
  writeFileSync(join(OUT, name + ".png"), await page.screenshot(false));
};
const open = async (query = "") => {
  await page.go(BASE + "/party-hall" + query, 1500);
  await page.waitFor(`document.body.innerText.includes('About the hall') && !!document.querySelector('[data-hall-form]')`, "party hall page");
  await sleep(700); // entrance animations finished
};
const setValue = (selector, value) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
const layout = () => ev(`(() => {
  const vw = document.documentElement.clientWidth;
  const off = [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1); });
  const clipped = [...document.querySelectorAll('main h2, main h3, main dd, main button, main [data-sticky-actions] span')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.innerText.slice(0, 30));
  const cards = [...document.querySelectorAll('[role=radiogroup][aria-label="Package"] > div')].map((c) => c.getBoundingClientRect());
  const small = [...document.querySelectorAll('main button, main select, main input, main textarea')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width) return false; const a = getComputedStyle(e, '::before'); const extra = a.content !== 'none' ? 11 : 0; return r.height + extra < 44; }).map((e) => (e.innerText || e.type) + ':' + Math.round(e.getBoundingClientRect().height));
  const hero = document.querySelector('section[aria-labelledby="about-hall"] > div').getBoundingClientRect();
  const bar = ${BAR}; const bs = getComputedStyle(bar);
  return { overflow: document.documentElement.scrollWidth > vw, off: off.length, offFirst: off[0] ? off[0].tagName + '.' + String(off[0].className).slice(0, 50) : null, clipped, small,
    cardWidths: [...new Set(cards.map((r) => Math.round(r.width)))], cardCount: cards.length, heroH: Math.round(hero.height), vh: innerHeight,
    bar: { shown: bs.display !== 'none', position: bs.position, h: Math.round(bar.getBoundingClientRect().height), text: bar.innerText.replace(/\\n/g, ' | ') },
    footerH: Math.round(document.querySelector('footer').getBoundingClientRect().height), footerLinks: document.querySelectorAll('footer a').length };
})()`);
/** Fields and messages under the bar once the page has settled. */
const covered = () => ev(`(() => { const bar = ${BAR}; if (getComputedStyle(bar).display === 'none') return [];
  const b = bar.getBoundingClientRect();
  return [...document.querySelectorAll('main input, main select, main textarea, main [role=alert], main [data-form-problem], footer a')].filter((e) => !bar.contains(e)).map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.height > 0 && r.bottom > b.top + 1 && r.top < b.bottom - 1).map(({ e }) => e.tagName + ':' + (e.innerText || e.name || e.type || '').slice(0, 20)); })()`);

try {
  for (const w of [320, 360, 375, 390, 430, 768, 1440]) {
    const label = `${w}px`; const before = problems.length;
    await page.viewport(w, w < 768 ? 780 : 900);

    // ---------- one package ----------
    mode = { stub: true, packages: PACKAGES.slice(0, 1), signedIn: false };
    await open();
    const one = await layout();
    if (one.overflow || one.off) problem(`${label}: sideways overflow ${JSON.stringify({ off: one.off, first: one.offFirst })}`);
    if (one.clipped.length) problem(`${label}: clipped text ${JSON.stringify(one.clipped)}`);
    if (one.small.length) problem(`${label}: touch targets under 44px ${JSON.stringify(one.small)}`);
    if (w < 768 && one.heroH > one.vh * 0.32) problem(`${label}: the photo panel takes ${one.heroH}px of a ${one.vh}px screen`);
    if (one.cardCount !== 1 || (w < 768 && one.cardWidths[0] < w - 40)) problem(`${label}: a single package should fill the column on a phone: ${JSON.stringify(one.cardWidths)}`);
    if (w < 1024) {
      if (!one.bar.shown || one.bar.position !== "sticky" || one.bar.h > 96) problem(`${label}: enquiry bar ${JSON.stringify(one.bar)}`);
      if (!one.bar.text.includes("Choose a date")) problem(`${label}: the bar should ask for the date first: ${one.bar.text}`);
    } else if (one.bar.shown) problem(`${label}: the mobile enquiry bar is shown on desktop`);
    if (w < 768 && one.footerH > 330) problem(`${label}: the footer is ${one.footerH}px tall`);
    if (one.footerLinks < 9) problem(`${label}: footer links missing (${one.footerLinks})`);
    await shot(`party-hall-${w}-1-hall`);
    await shot(`party-hall-${w}-2-one-package`, "#packages");

    // ---------- three packages: select one ----------
    mode.packages = PACKAGES;
    await open(`?date=${DAY}`);
    const many = await layout();
    if (many.overflow || many.off || many.clipped.length) problem(`${label}: with three packages ${JSON.stringify({ off: many.off, first: many.offFirst, clipped: many.clipped })}`);
    if (many.cardCount !== 3 || many.cardWidths.length !== 1) problem(`${label}: package cards differ in width ${JSON.stringify(many.cardWidths)}`);
    await ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="Package"] [role=radio]')][1].click()`);
    await page.waitFor(`document.querySelectorAll('[role=radiogroup][aria-label="Package"] [aria-checked="true"]').length === 1`, "package selected");
    await sleep(350);
    const sel = await ev(`(() => { const cards = [...document.querySelectorAll('[role=radiogroup][aria-label="Package"] > div')]; return { text: cards[1].innerText.replace(/\\n/g, ' | '), ring: getComputedStyle(cards[1]).borderColor !== getComputedStyle(cards[0]).borderColor }; })()`);
    if (!sel.ring || !/Selected/.test(sel.text)) problem(`${label}: the selected package is not distinguished ${JSON.stringify(sel)}`);
    await shot(`party-hall-${w}-3-packages-selected`, "#packages");

    // ---------- event details: slots, capacity rule, estimate ----------
    await page.waitFor(`document.querySelectorAll('select option').length === 3`, "slots for the date");
    const opts = await ev(`[...document.querySelectorAll('select option')].map((o) => o.textContent + (o.disabled ? ' [off]' : '')).join(' / ')`);
    if (!/not available \[off\]/.test(opts)) problem(`${label}: the taken slot should be listed as not available: ${opts}`);
    await setValue("input[inputmode=numeric]", "60");
    await page.waitFor(`document.body.innerText.includes('The hall holds up to 40 guests.')`, "capacity message");
    await shot(`party-hall-${w}-4-capacity-message`, "input[inputmode=numeric]");
    await setValue("input[inputmode=numeric]", "25");
    await page.waitFor(`!document.body.innerText.includes('The hall holds up to 40 guests.')`, "capacity message cleared");
    await setValue("select", await ev(`[...document.querySelectorAll('select option')].find((o) => o.value && !o.disabled).value`));
    await page.waitFor(`document.body.innerText.includes('₹16,250')`, "estimate 650 × 25");
    if (w < 1024 && !(await ev(`${BAR}.innerText.includes('₹16,250') && ${BAR}.innerText.includes('Add your name')`))) problem(`${label}: bar should show the estimate and ask for the name: ${await ev(`${BAR}.innerText`)}`);

    // Focus each field as Tab / the keyboard's "next" does: it must rest clear of the bar.
    for (const s of ["input[type=date]", "select", "input[inputmode=numeric]", "input[inputmode=decimal]", "input[autocomplete=name]", "input[type=email]", "textarea"]) {
      await ev(`window.scrollTo(0, 0)`); await sleep(120);
      await ev(`document.querySelector('[data-hall-form] ${s}').focus()`); await sleep(300);
      const f = await ev(`(() => { const r = document.activeElement.getBoundingClientRect(); const bar = ${BAR}; const sticks = getComputedStyle(bar).display !== 'none';
        return { focused: document.activeElement.matches('[data-hall-form] ${s}'), top: Math.round(r.top), bottom: Math.round(r.bottom), barTop: sticks ? Math.round(bar.getBoundingClientRect().top) : innerHeight }; })()`);
      if (!f.focused || f.top < 0 || f.bottom > f.barTop) problem(`${label}: focusing ${s} leaves it hidden or under the bar ${JSON.stringify(f)}`);
    }
    await setValue("input[autocomplete=name]", "Test Customer");
    await setValue("textarea", "Test requirement text for the layout check.");
    await page.waitFor(`document.body.innerText.includes('43/1000')`, "character count");
    if (w < 1024 && !(await ev(`${BAR}.innerText.includes('Ready to send')`))) problem(`${label}: the bar does not say the enquiry is ready`);
    if (!(await ev(`document.body.innerText.includes('This is an enquiry, not a confirmed booking.') && document.body.innerText.includes('25% of the quoted total')`))) problem(`${label}: the enquiry notice is missing`);
    await shot(`party-hall-${w}-5-event-details`, 'section[aria-labelledby="hall-step-1"]');
    await shot(`party-hall-${w}-6-your-details`, 'section[aria-labelledby="hall-step-2"]');

    // ---------- end of the form and end of the page ----------
    await ev(`document.querySelector('[data-hall-form]').scrollIntoView({ block: 'end' })`); await sleep(350);
    const endForm = await covered();
    if (endForm.length) problem(`${label}: at the end of the form the bar covers ${JSON.stringify(endForm)}`);
    await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(400);
    const endPage = await covered();
    if (endPage.length) problem(`${label}: at the end of the page the bar covers ${JSON.stringify(endPage)}`);
    if (w < 1024) writeFileSync(join(OUT, `party-hall-${w}-7-end-of-page.png`), await page.screenshot(false));

    // ---------- a date with no free slot ----------
    await setValue("input[type=date]", EMPTY_DAY);
    await page.waitFor(`document.body.innerText.includes('No time slots are free on this date. Please choose another date.')`, "no slots message");
    if ((await ev(`document.querySelectorAll('select option').length`)) !== 1) problem(`${label}: a date without slots lists options`);

    // ---------- accessibility ----------
    if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
    const axe = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((v) => v.id + ' (' + v.impact + ' x' + v.nodes.length + '): ' + v.nodes[0].target.join(' ')))`);
    for (const v of axe) problem(`${label}: axe ${v}`);

    if (problems.length === before) pass(`${label}: no overflow or clipped text; 44px+ targets; even package cards and a clear selection; capacity rule and estimate; ${w < 1024 ? "sticky bar that never covers a field or the footer; " : ""}no-slot message; axe clean`);
  }

  // Short screen (phone keyboard open / landscape): the bar stops sticking.
  await page.viewport(390, 420);
  await open();
  const short = await ev(`getComputedStyle(${BAR}).position`);
  if (short !== "static") problem(`short screen: the bar is ${short}`); else pass("short screen (390×420, as with the keyboard open): the bar no longer sticks");

  // Signed-in customer: name and email come from the account; the number is shown as verified.
  mode.signedIn = true;
  await page.viewport(390, 780);
  await open();
  await page.waitFor(`document.querySelector('input[autocomplete=name]').value === 'Test Customer' && document.querySelector('input[type=email]').value === 'test.customer@example.com'`, "details prefilled");
  await page.waitFor(`document.body.innerText.includes('Verified via OTP at login')`, "verified number");
  await shot("party-hall-390-8-signed-in-details", 'section[aria-labelledby="hall-step-2"]');
  pass("signed-in customer: name and email filled in from the account and the mobile number shown as Verified (not asked again)");
  mode.signedIn = false;

  // Reduced motion.
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await open();
  const moving = await ev(`[...document.querySelectorAll('main *')].filter((e) => { const s = getComputedStyle(e); return (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01) || parseFloat(s.transitionDuration) > 0.01; }).length`);
  if (moving) problem(`reduced motion: ${moving} elements still animate or transition`); else pass("reduced motion: no animation or transition on the page");
  await page.send("Emulation.setEmulatedMedia", { features: [] });

  // The footer is compact only here: the home page keeps the full one.
  await page.viewport(390, 780);
  await page.go(BASE + "/", 2500);
  await page.waitFor(`!!document.querySelector('footer')`, "home footer");
  const home = await ev(`({ h: Math.round(document.querySelector('footer').getBoundingClientRect().height), logo: !!document.querySelector('footer img')?.getClientRects().length })`);
  if (!home.logo) problem("the home page footer lost its brand block"); else pass(`the footer is compact only on the Party Hall page (home page footer unchanged, ${home.h}px with the brand block)`);

  // ---------- Part 2: the real published configuration (public GET only) ----------
  mode = { stub: false, packages: [], signedIn: false };
  const real = await ev(`fetch('http://localhost:8080/api/v1/public/party-hall').then((r) => r.json()).then((j) => j.data).catch(() => null)`);
  if (real?.open) {
    for (const w of [390, 1440]) {
      await page.viewport(w, w < 768 ? 780 : 900);
      await open();
      await shot(`party-hall-real-config-${w}-1-top`);
      if (real.packages.length) await shot(`party-hall-real-config-${w}-2-packages`, "#packages");
      await shot(`party-hall-real-config-${w}-3-event-details`, 'section[aria-labelledby="hall-step-1"]');
    }
    const shown = await ev(`({ capacity: document.body.innerText.includes(${JSON.stringify(real.minGuests ? `${real.minGuests}–${real.maxGuests} guests` : `Up to ${real.maxGuests} guests`)}), max: document.querySelector('input[inputmode=numeric]').max, example60: /e\\.g\\. 60/.test(document.body.innerText + document.querySelector('input[inputmode=numeric]').placeholder) })`);
    if (!shown.capacity || shown.max !== String(real.maxGuests) || shown.example60) problem(`real configuration: capacity shown inconsistently ${JSON.stringify(shown)}`);
    else pass(`real configuration: capacity ${real.minGuests ? real.minGuests + "–" : "up to "}${real.maxGuests} guests is what the page shows and what the guest field allows; ${real.packages.length} package(s); no hard-coded example number`);
  } else console.log("NOTE the real configuration has party hall enquiries closed, so there are no real-configuration screenshots");

  const errors = page.errors.filter((e) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource|401/.test(String(e)));
  if (errors.length) problem("console errors: " + errors.slice(0, 5).join(" | ")); else pass("no browser console errors (the stubbed 401 for a signed-out visitor aside)");
} finally {
  await page.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problems; screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
