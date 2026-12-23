// Visual, layout and accessibility check of the Book a Table form without a login and without touching any database.
// The booking configuration, availability and the customer's own calls are answered inside the browser with obvious
// test data (the real settings may have online booking closed, in which case the form is not shown at all).
// Nothing is ever sent: every non-GET request to these paths is blocked.
//
// Usage: node e2e/booking-preview.mjs [screenshot-dir]      (needs the web app on http://localhost:3000)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/book-a-table-redesign";
mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const iso = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + offset * 86_400_000));
const DATES = [0, 1, 2, 3, 4, 5, 6, 7].map(iso);
const EMPTY_DATE = DATES[2]; // this date has no times, to show the empty state
const INFO = { open: true, dates: DATES, maxGuests: 8, approvalAboveGuests: 6, seatingAreas: ["Indoor", "Patio"], slotLengthMinutes: 60,
  cancellationPolicy: "Test policy text: free cancellation up to 2 hours before the booking.", cancellationCutoffMinutes: 120 };
const PROFILE = { id: "preview", phone: "+919000000001", fullName: "Test Customer", email: null, vehicleNumber: null, vehicleDescription: null, memberSince: "2026-01-15T10:00:00Z" };
let signedIn = false;

function availability(url) {
  const date = url.searchParams.get("date"); const guests = Number(url.searchParams.get("guests")); const seating = url.searchParams.get("seating");
  const slots = date === EMPTY_DATE ? [] : [12, 13, 14, 15, 18, 19, 20, 21].map((h, i) => {
    const startsAt = new Date(`${date}T${String(h).padStart(2, "0")}:00:00+05:30`).toISOString();
    const endsAt = new Date(new Date(startsAt).getTime() + 3_600_000).toISOString();
    const status = i === 3 ? "FULL" : guests > 6 ? "NEEDS_APPROVAL" : "AVAILABLE";
    return { startsAt, endsAt, status, options: status === "FULL" ? [] : [{ seatingArea: seating ?? "Indoor", tables: guests > 4 ? 2 : 1, seats: guests > 4 ? 8 : 4, combined: guests > 4 }] };
  });
  return { date, partySize: guests, seatingArea: seating, partyHallSuggested: false, slots };
}

let passed = 0; const problems = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

const page = await launch(9349);
await page.send("Fetch.enable", { patterns: ["*/api/v1/public/table-booking*", "*/api/v1/auth/customer/me*", "*/api/v1/customers/me*"].map((urlPattern) => ({ urlPattern })) });
page.on("Fetch.requestPaused", ({ requestId, request }) => {
  const url = new URL(request.url);
  const headers = [
    { name: "Access-Control-Allow-Origin", value: BASE }, { name: "Access-Control-Allow-Credentials", value: "true" }, { name: "Content-Type", value: "application/json" },
  ];
  const reply = (code, json) => page.send("Fetch.fulfillRequest", { requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(JSON.stringify({ ...json, timestamp: new Date().toISOString() })).toString("base64") });
  if (request.method !== "GET") return page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }); // nothing is ever written
  if (url.pathname === "/api/v1/public/table-booking") return reply(200, { success: true, data: INFO });
  if (url.pathname === "/api/v1/public/table-booking/availability") return reply(200, { success: true, data: availability(url) });
  if (!signedIn) return reply(401, { success: false, error: { code: "UNAUTHENTICATED", message: "Log in" } });
  if (url.pathname === "/api/v1/auth/customer/me") return reply(200, { success: true, data: { fullName: PROFILE.fullName } });
  if (url.pathname === "/api/v1/customers/me") return reply(200, { success: true, data: PROFILE });
  return page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
});

const ev = (e) => page.eval(e);
// Viewport screenshots (a full-page capture does not draw sticky elements where a visitor sees them).
const shot = async (name, scrollTo) => {
  await ev(scrollTo ? `document.querySelector(${JSON.stringify(scrollTo)}).scrollIntoView({ block: 'center' })` : `window.scrollTo(0, 0)`);
  await sleep(350);
  writeFileSync(join(OUT, name + ".png"), await page.screenshot(false));
};
const DATE_RADIOS = `[...document.querySelectorAll('[role=radiogroup][aria-label="Date"] [role=radio]')]`;
const TIME_RADIOS = `[...document.querySelectorAll('[role=radiogroup][aria-label="Time"] [role=radio]')]`;
const BAR = `document.querySelector('[data-sticky-actions]')`;
const open = async () => {
  await page.go(BASE + "/book-a-table", 1500);
  await page.waitFor(`${TIME_RADIOS}.length === 8`, "booking form with times");
  await sleep(600); // entrance animations finished
};
const pickDate = async (i, wait) => { await ev(`${DATE_RADIOS}[${i}].click()`); await page.waitFor(wait, "date " + i); await sleep(250); };
/** Rectangles that must never be under the bar once the page has settled. */
const covered = () => ev(`(() => {
  const bar = ${BAR}; if (!bar || getComputedStyle(bar).display === 'none') return [];
  const b = bar.getBoundingClientRect();
  return [...document.querySelectorAll('[data-booking-form] input, [data-booking-form] select, [data-booking-form] [role=radio], [data-booking-form] [data-form-problem], [data-booking-form] [role=alert]')]
    .filter((e) => !bar.contains(e)).map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.height > 0 && r.bottom > b.top + 1 && r.top < b.bottom - 1 && r.top < innerHeight)
    .map(({ e }) => e.tagName + ':' + (e.getAttribute('aria-label') || e.name || e.id || '').slice(0, 30));
})()`);

try {
  for (const w of [320, 375, 390, 430, 768, 1440]) {
    const label = `${w}px`;
    const before = problems.length;
    await page.viewport(w, w < 768 ? 780 : 900);
    await open();

    // --- layout of the form as first shown
    const first = await ev(`(() => {
      const vw = document.documentElement.clientWidth;
      const row = document.querySelector('[role=radiogroup][aria-label="Date"]'); const rr = row.getBoundingClientRect();
      const dates = ${DATE_RADIOS}.map((b) => b.getBoundingClientRect());
      const sel = ${DATE_RADIOS}.find((b) => b.getAttribute('aria-checked') === 'true').getBoundingClientRect();
      const times = ${TIME_RADIOS}.map((b) => b.getBoundingClientRect());
      const guestBtns = [...document.querySelectorAll('[role=group][aria-label="Guests"] button')].map((b) => b.getBoundingClientRect());
      const progress = document.querySelector('nav[aria-label="Booking progress"]').getBoundingClientRect();
      const off = [...document.querySelectorAll('main *')].filter((e) => { if (row.contains(e)) return false; const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1); });
      const clipped = [...document.querySelectorAll('nav[aria-label="Booking progress"] li > span:not(.sr-only):not([aria-hidden]), [role=radio] span, [data-sticky-actions] button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText);
      const bar = ${BAR}; const bs = getComputedStyle(bar);
      return { overflow: document.documentElement.scrollWidth > vw, off: off.length, offFirst: off[0] ? off[0].tagName + '.' + String(off[0].className).slice(0, 50) : null, clipped,
        dateWidths: [...new Set(dates.map((r) => Math.round(r.width)))], dateH: Math.round(dates[0].height),
        selInside: sel.left >= rr.left - 1 && sel.right <= rr.right + 1, firstDateInside: dates[0].left >= rr.left - 1,
        timeWidths: [...new Set(times.map((r) => Math.round(r.width)))].length, timeH: Math.round(times[0].height), timeCols: new Set(times.map((r) => Math.round(r.left))).size,
        guestBtn: Math.min(...guestBtns.map((r) => Math.min(r.width, r.height))), progressH: Math.round(progress.height),
        bar: { shown: bs.display !== 'none', position: bs.position, h: Math.round(bar.getBoundingClientRect().height), text: bar.innerText.replace(/\\n/g, ' | '), disabled: bar.querySelector('button').disabled } };
    })()`);
    if (first.overflow || first.off) problem(`${label}: sideways overflow ${JSON.stringify({ overflow: first.overflow, off: first.off, first: first.offFirst })}`);
    if (first.clipped.length) problem(`${label}: clipped text ${JSON.stringify(first.clipped)}`);
    if (first.dateWidths.length !== 1) problem(`${label}: date cards differ in width ${first.dateWidths}`);
    if (!first.selInside || !first.firstDateInside) problem(`${label}: the selected date card is cut off`);
    if (first.timeWidths !== 1) problem(`${label}: time cards differ in width`);
    if (first.dateH < 44 || first.timeH < 44 || first.guestBtn < 44) problem(`${label}: touch target below 44px ${JSON.stringify({ date: first.dateH, time: first.timeH, guest: first.guestBtn })}`);
    if (first.progressH > 48) problem(`${label}: the progress indicator is ${first.progressH}px tall`);
    if (w < 1024) {
      if (!first.bar.shown || first.bar.position !== "sticky") problem(`${label}: booking bar ${JSON.stringify(first.bar)}`);
      if (first.bar.h > 96) problem(`${label}: the booking bar is ${first.bar.h}px tall`);
      if (!first.bar.disabled || !first.bar.text.includes("Choose a time")) problem(`${label}: before a time is chosen the bar should be disabled with a hint: ${first.bar.text}`);
    } else if (first.bar.shown) problem(`${label}: the mobile booking bar is shown on desktop`);
    await shot(`book-a-table-${w}-1-start`);

    // --- every date can be brought fully into view; the last one too
    await pickDate(DATES.length - 1, `${TIME_RADIOS}.length === 8`);
    await sleep(500);
    if (!(await ev(`(() => { const row = document.querySelector('[role=radiogroup][aria-label="Date"]').getBoundingClientRect(); const s = ${DATE_RADIOS}.at(-1).getBoundingClientRect(); return s.left >= row.left - 1 && s.right <= row.right + 1; })()`))) problem(`${label}: the last date is cut off after selecting it`);

    // --- empty state
    await pickDate(2, `document.body.innerText.includes('No available times for this date')`);
    const empty = await ev(`(() => { const card = document.querySelector('section[aria-labelledby="step-2"]'); return { h: Math.round(card.getBoundingClientRect().height), text: card.innerText, radios: ${TIME_RADIOS}.length,
      confirmDisabled: [...document.querySelectorAll('button')].filter((b) => /Confirm Booking|Request/.test(b.innerText)).every((b) => b.disabled) }; })()`);
    if (!empty.text.includes("Please select another date to explore available booking times.") || empty.radios) problem(`${label}: empty state ${JSON.stringify(empty)}`);
    if (empty.h > 330) problem(`${label}: the empty Time card is ${empty.h}px tall`);
    if (!empty.confirmDisabled) problem(`${label}: Confirm is enabled on a date with no times`);
    await shot(`book-a-table-${w}-2-no-times`, 'section[aria-labelledby="step-2"]');
    await ev(`[...document.querySelectorAll('button')].find((b) => b.innerText.includes('Choose another date')).click()`);
    await sleep(400);
    if (!(await ev(`document.activeElement?.getAttribute('role') === 'radio' && document.activeElement.closest('[aria-label="Date"]') !== null`))) problem(`${label}: "Choose another date" did not move focus to the dates`);

    // --- choose date, guests, time, name
    await pickDate(1, `${TIME_RADIOS}.length === 8`);
    await ev(`document.querySelector('button[aria-label="Increase guests"]').click()`);
    await page.waitFor(`document.querySelector('output[aria-label="Guests"]').textContent === '3'`, "3 guests");
    await page.waitFor(`${TIME_RADIOS}.length === 8`, "times for 3");
    await sleep(300);
    await ev(`${TIME_RADIOS}.find((b) => !b.disabled).click()`);
    await page.waitFor(`${TIME_RADIOS}.some((b) => b.getAttribute('aria-checked') === 'true')`, "time selected");
    const mid = await ev(`({ bar: ${BAR}.innerText.replace(/\\n/g, ' | '), full: ${TIME_RADIOS}.filter((b) => b.disabled).length })`);
    if (w < 1024 && !mid.bar.includes("Add your name")) problem(`${label}: after choosing a time the bar should ask for the name: ${mid.bar}`);
    if (mid.full !== 1) problem(`${label}: the full slot should be disabled`);

    // Focus each field the way Tab / the keyboard's "next" does; it must come to rest clear of the bar.
    for (const sel of ['input[autocomplete=name]', 'select', 'input[maxlength="300"]']) {
      await ev(`window.scrollTo(0, 0)`); await sleep(150);
      await ev(`document.querySelector('[data-booking-form] ${sel}').focus()`); await sleep(350);
      // Only the focused field matters here: fields further down are naturally still below the bar until scrolled to.
      const f = await ev(`(() => { const r = document.activeElement.getBoundingClientRect(); const bar = ${BAR}; const b = bar.getBoundingClientRect(); const sticks = getComputedStyle(bar).display !== 'none';
        return { focused: document.activeElement.matches('[data-booking-form] ${sel}'), top: Math.round(r.top), bottom: Math.round(r.bottom), barTop: sticks ? Math.round(b.top) : innerHeight }; })()`);
      if (!f.focused || f.top < 0 || f.bottom > f.barTop) problem(`${label}: focusing ${sel} leaves it hidden or under the bar ${JSON.stringify(f)}`);
    }
    await ev(`(() => { const i = document.querySelector('input[autocomplete=name]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'Test Customer'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.waitFor(`[...document.querySelectorAll('button')].filter((b) => /Confirm Booking/.test(b.innerText)).some((b) => !b.disabled)`, "confirm enabled");
    if (w < 1024 && !(await ev(`${BAR}.innerText.includes('Ready to book')`))) problem(`${label}: the bar does not say the booking is ready`);
    const steps = await ev(`[...document.querySelectorAll('nav[aria-label="Booking progress"] li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim()).join(' / ')`);
    if ((steps.match(/\(complete\)/g) || []).length !== 3) problem(`${label}: all three steps should be complete: ${steps}`);

    // --- scrolled to the end: the bar rests after the form and covers nothing
    await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(400);
    const end = await covered();
    if (end.length) problem(`${label}: at the end of the page the bar covers ${JSON.stringify(end)}`);
    if (w < 1024) writeFileSync(join(OUT, `book-a-table-${w}-5-end-of-page.png`), await page.screenshot(false));
    await shot(`book-a-table-${w}-3-time-chosen`, 'section[aria-labelledby="step-2"]');
    await shot(`book-a-table-${w}-4-details-ready`, 'section[aria-labelledby="step-3"]');

    // --- accessibility
    if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
    const axe = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((v) => v.id + ' (' + v.impact + ' x' + v.nodes.length + '): ' + v.nodes[0].target.join(' ')))`);
    for (const v of axe) problem(`${label}: axe ${v}`);

    if (problems.length === before) pass(`${label}: no overflow or clipped text; even date and time cards, selected date in view; 44px+ targets; compact progress${w < 1024 ? " and sticky bar that never covers a field" : ""}; empty state; axe clean`);
  }

  // Short screen (phone keyboard open / landscape): the bar stops sticking.
  await page.viewport(390, 420);
  await open();
  const short = await ev(`getComputedStyle(${BAR}).position`);
  if (short !== "static") problem(`short screen: the bar is ${short}`); else pass("short screen (390×420, as with the keyboard open): the bar no longer sticks, so it cannot sit over the field being typed in");

  // Signed-in customer: name filled from the account, verified number shown, nothing to re-enter.
  signedIn = true;
  await page.viewport(390, 780);
  await open();
  await page.waitFor(`document.querySelector('input[autocomplete=name]').value === 'Test Customer'`, "name prefilled");
  await page.waitFor(`document.body.innerText.includes('Verified via OTP at login')`, "verified number");
  await ev(`document.querySelector('input[autocomplete=name]').scrollIntoView({ block: 'center' })`); await sleep(300);
  writeFileSync(join(OUT, "book-a-table-390-6-signed-in-details.png"), await page.screenshot(false));
  pass("signed-in customer: name filled in from the account and the mobile number shown as Verified (not asked again)");
  signedIn = false;

  // Reduced motion.
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await open();
  const moving = await ev(`[...document.querySelectorAll('main *')].filter((e) => { const s = getComputedStyle(e); return (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01) || parseFloat(s.transitionDuration) > 0.01; }).length`);
  if (moving) problem(`reduced motion: ${moving} elements still animate or transition`); else pass("reduced motion: no animation or transition on the page");
  await page.send("Emulation.setEmulatedMedia", { features: [] });

  const errors = page.errors.filter((e) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource|401/.test(String(e)));
  if (errors.length) problem("console errors: " + errors.slice(0, 5).join(" | ")); else pass("no browser console errors (the stubbed 401 for a signed-out visitor aside)");
} finally {
  await page.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problems; screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
