// Browser check of the shared dropdown (ui/Field.tsx → Select) on customer pages, with screenshots.
// Menu uses the published menu (read-only). Book a Table and Party Hall get their configuration answered
// inside the browser with test data so their forms are shown. Every non-GET request to the API is blocked.
//
// Usage: node e2e/dropdown-preview.mjs [screenshot-dir]      (needs the web app on :3000 and the API on :8080)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/dropdown-standard";
mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const iso = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + offset * 86_400_000));
const DAY = iso(10);

let passed = 0; const problems = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

const page = await launch(9357);
await page.send("Fetch.enable", { patterns: [{ urlPattern: "http://localhost:8080/*" }] });
page.on("Fetch.requestPaused", ({ requestId, request }) => {
  const url = new URL(request.url);
  const headers = [{ name: "Access-Control-Allow-Origin", value: BASE }, { name: "Access-Control-Allow-Credentials", value: "true" }, { name: "Content-Type", value: "application/json" }];
  const reply = (data) => page.send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: headers, body: Buffer.from(JSON.stringify({ success: true, data, timestamp: new Date().toISOString() })).toString("base64") });
  if (request.method !== "GET" && request.method !== "OPTIONS") return page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  const at = (d, h) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00+05:30`).toISOString();
  if (url.pathname === "/api/v1/public/table-booking") return reply({ open: true, dates: [0, 1, 2, 3].map(iso), maxGuests: 8, approvalAboveGuests: null, seatingAreas: [], slotLengthMinutes: 60, cancellationPolicy: null, cancellationCutoffMinutes: null });
  if (url.pathname === "/api/v1/public/table-booking/availability") { const d = url.searchParams.get("date"); return reply({ date: d, partySize: Number(url.searchParams.get("guests")), seatingArea: null, partyHallSuggested: false, slots: [12, 13, 19].map((h) => ({ startsAt: at(d, h), endsAt: at(d, h + 1), status: "AVAILABLE", options: [{ seatingArea: null, tables: 1, seats: 4, combined: false }] })) }); }
  if (url.pathname === "/api/v1/public/party-hall") return reply({ open: true, name: "Party Hall", description: null, minGuests: null, maxGuests: 40, packages: [], slots: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dayOfWeek: d, opensAt: "12:00:00", closesAt: "16:00:00", closesNextDay: false })), minNoticeDays: null, earliestDate: iso(1), advanceType: null, advanceValue: null, cancellationPolicy: null });
  if (url.pathname === "/api/v1/public/party-hall/availability") { const d = url.searchParams.get("date"); return reply({ date: d, slots: [{ startsAt: at(d, 12), endsAt: at(d, 16), available: true }, { startsAt: at(d, 19), endsAt: at(d, 23), available: false }] }); }
  return page.send("Fetch.continueRequest", { requestId });
});

const ev = (e) => page.eval(e);
const S = (id) => `document.querySelector(${JSON.stringify(id)})`;                       // the <select>
const TRIGGER = (id) => `${S(id)}.parentElement.querySelector('[data-select-trigger]')`;
const LIST = (id) => `${S(id)}.parentElement.querySelector('[data-select-list]')`;
const mouseDown = (el) => ev(`${el}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`);
const key = async (k, code = k) => { for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38, End: 35, Home: 36, " ": 32 }[k], text: type === "keyDown" && (k === "Enter" ? "\r" : k === " " ? " " : undefined) || undefined }); await sleep(120); };
const shot = (name) => sleep(350).then(async () => writeFileSync(join(OUT, name + ".png"), await page.screenshot(false)));
const hydrated = (sel) => page.waitFor(`(() => { const el = ${S(sel)}; return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps')); })()`, "hydration of " + sel, 40000);

/** Opens the dropdown and checks the popup: styled list (never the browser's), inside the screen, sensible sizes. */
async function check(label, sel, { pick, expectFlip } = {}) {
  await ev(`${S(sel)}.scrollIntoView({ block: ${expectFlip ? "'end'" : "'center'"} })`); await sleep(250);
  const before = await ev(`${S(sel)}.value`);
  await mouseDown(TRIGGER(sel));
  await page.waitFor(`!!${LIST(sel)}`, label + ": list opens");
  await sleep(250);
  const m = await ev(`(() => { const s = ${S(sel)}, t = ${TRIGGER(sel)}, l = ${LIST(sel)}; const tr = t.getBoundingClientRect(), lr = l.getBoundingClientRect(); const items = [...l.querySelectorAll('li')]; const cs = getComputedStyle(l);
    return { focus: document.activeElement === s, vw: document.documentElement.clientWidth, vh: innerHeight, trigger: [Math.round(tr.height), Math.round(tr.width)], list: [Math.round(lr.left), Math.round(lr.top), Math.round(lr.right), Math.round(lr.bottom)],
      above: lr.bottom <= tr.top + 2, sameWidth: Math.abs(lr.width - tr.width) < 2, itemH: Math.min(...items.map((i) => i.getBoundingClientRect().height)), font: parseFloat(getComputedStyle(items[0]).fontSize),
      labels: items.map((i) => i.innerText.trim()), options: [...s.options].map((o) => o.textContent), selected: items.filter((i) => i.dataset.selected === 'true').map((i) => i.innerText.trim()), current: s.selectedOptions[0]?.textContent,
      tick: !!l.querySelector('li[data-selected="true"] svg'), bg: cs.backgroundColor, radius: parseFloat(cs.borderRadius), shadow: cs.boxShadow !== 'none', chevron: getComputedStyle(t.querySelector('svg')).rotate || getComputedStyle(t.querySelector('svg')).transform,
      // Every option in view must be the top-most thing at its own centre (nothing painted over the list).
      covered: items.filter((i) => { const r = i.getBoundingClientRect(); const cy = r.top + r.height / 2; if (cy < lr.top || cy > lr.bottom) return false; /* scrolled out of view inside the list */ const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(top && l.contains(top)); }).map((i) => i.innerText.trim()),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth, selectVisible: getComputedStyle(s).opacity !== '0' || getComputedStyle(s).pointerEvents !== 'none' }; })()`);
  if (!m.focus) problem(`${label}: focus is not on the control after opening`);
  if (m.trigger[0] < 44 || m.trigger[0] > 48) problem(`${label}: trigger height ${m.trigger[0]}px`);
  if (m.list[0] < 0 || m.list[2] > m.vw + 1 || m.list[1] < 0 || m.list[3] > m.vh + 1) problem(`${label}: the list leaves the screen ${JSON.stringify(m.list)} in ${m.vw}×${m.vh}`);
  if (!m.sameWidth) problem(`${label}: the list is not the width of its trigger`);
  if (m.itemH < 44) problem(`${label}: option height ${m.itemH}px`);
  if (m.font > 16) problem(`${label}: option text ${m.font}px`);
  if (JSON.stringify(m.labels) !== JSON.stringify(m.options)) problem(`${label}: list shows ${JSON.stringify(m.labels)} but the control has ${JSON.stringify(m.options)}`);
  if (m.selected.length !== 1 || m.selected[0] !== m.current || !m.tick) problem(`${label}: selected option not marked ${JSON.stringify({ selected: m.selected, current: m.current, tick: m.tick })}`);
  if (m.bg !== "rgb(255, 255, 255)" || m.radius < 6 || !m.shadow) problem(`${label}: popup style ${JSON.stringify({ bg: m.bg, radius: m.radius, shadow: m.shadow })}`);
  if (!/180deg|matrix\(-1/.test(m.chevron)) problem(`${label}: the chevron does not turn when open (${m.chevron})`);
  if (m.covered.length) problem(`${label}: something is painted over these options: ${JSON.stringify(m.covered)}`);
  if (m.overflow) problem(`${label}: the page scrolls sideways while the list is open`);
  if (m.selectVisible) problem(`${label}: the browser's own select is visible or clickable`);
  if (expectFlip && !m.above) problem(`${label}: with no room below, the list should open upwards ${JSON.stringify(m.list)}`);
  if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
  const axe = await ev(`axe.run(${S(sel)}.closest('main') ?? document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((v) => v.id + ' (' + v.impact + '): ' + v.nodes[0].target.join(' ')))`);
  for (const v of axe) problem(`${label}: axe ${v}`);
  await shot(label.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-open");

  // Escape, outside click.
  await key("Escape");
  if (await ev(`!!${LIST(sel)}`)) problem(`${label}: Escape does not close the list`);
  if (!(await ev(`document.activeElement === ${S(sel)}`))) problem(`${label}: focus lost after Escape`);
  await mouseDown(TRIGGER(sel)); await page.waitFor(`!!${LIST(sel)}`, label + ": reopen");
  await ev(`document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`); await sleep(150);
  if (await ev(`!!${LIST(sel)}`)) problem(`${label}: a click outside does not close the list`);
  if ((await ev(`${S(sel)}.value`)) !== before) problem(`${label}: the value changed without a choice`);

  // Choose with the mouse / finger.
  if (pick) {
    await mouseDown(TRIGGER(sel)); await page.waitFor(`!!${LIST(sel)}`, label + ": open to pick");
    await ev(`[...${LIST(sel)}.querySelectorAll('li')].find((li) => li.innerText.trim() === ${JSON.stringify(pick.label)}).click()`); await sleep(200);
    const after = await ev(`({ value: ${S(sel)}.value, shown: ${TRIGGER(sel)}.innerText.trim(), open: !!${LIST(sel)} })`);
    if (after.value !== pick.value || after.shown !== pick.label || after.open) problem(`${label}: picking "${pick.label}" gave ${JSON.stringify(after)}`);
  }
  // Keyboard: Enter opens, arrows change the value, Enter closes.
  await ev(`${S(sel)}.focus()`);
  await key("Enter");
  if (!(await ev(`!!${LIST(sel)}`))) problem(`${label}: Enter does not open the list`);
  const v0 = await ev(`${S(sel)}.selectedIndex`);
  await key("End"); const vEnd = await ev(`${S(sel)}.selectedIndex`);
  await key("Home"); const vHome = await ev(`${S(sel)}.selectedIndex`);
  await key("ArrowDown"); const vDown = await ev(`${S(sel)}.selectedIndex`);
  const enabled = await ev(`[...${S(sel)}.options].map((o, i) => o.disabled ? -1 : i).filter((i) => i >= 0)`);
  if (vEnd !== enabled.at(-1) || vHome !== enabled[0] || vDown !== (enabled[1] ?? enabled[0])) problem(`${label}: keyboard moved to ${JSON.stringify({ v0, vEnd, vHome, vDown })}, enabled ${JSON.stringify(enabled)}`);
  if (!(await ev(`${LIST(sel)}.querySelector('li[data-selected="true"]').innerText.trim() === ${S(sel)}.selectedOptions[0].textContent`))) problem(`${label}: the list does not follow the keyboard`);
  await key("Enter");
  if (await ev(`!!${LIST(sel)}`)) problem(`${label}: Enter does not close the list`);
}

try {
  for (const w of [360, 390, 1440]) {
    const tag = `${w}px`; const before = problems.length;
    await page.viewport(w, w < 768 ? 780 : 900);

    await page.go(BASE + "/menu", 2000);
    if (await ev(`!!${S("#menu-sort")}`)) {
      await hydrated("#menu-sort");
      await check(`menu sort ${tag}`, "#menu-sort", { pick: { label: "Price: high to low", value: "price-high" } });
    } else console.log("NOTE the published menu is empty, so the Menu page has no sort dropdown to check");

    await page.go(BASE + "/book-a-table", 2000);
    await page.waitFor(`!!document.querySelector('[data-booking-form] select')`, "booking form");
    await ev(`document.querySelector('[data-booking-form] select').id ||= 'occasion-check'`);
    const occ = "#" + (await ev(`CSS.escape(document.querySelector('[data-booking-form] select').id)`));
    await hydrated(occ);
    await check(`book a table occasion ${tag}`, occ, { pick: { label: "Birthday", value: "Birthday" }, expectFlip: w < 768 });

    await page.go(`${BASE}/party-hall?date=${DAY}`, 2000);
    await page.waitFor(`document.querySelectorAll('[data-hall-form] select option').length === 3`, "hall slots");
    const slot = "#" + (await ev(`CSS.escape(document.querySelector('[data-hall-form] select').id)`));
    await hydrated(slot);
    const free = await ev(`[...${S(slot)}.options].find((o) => o.value && !o.disabled).textContent`);
    const freeValue = await ev(`[...${S(slot)}.options].find((o) => o.value && !o.disabled).value`);
    // The taken slot is listed but cannot be chosen.
    await ev(`${S(slot)}.scrollIntoView({ block: 'center' })`); await mouseDown(TRIGGER(slot)); await page.waitFor(`!!${LIST(slot)}`, "slot list");
    await ev(`[...${LIST(slot)}.querySelectorAll('li')].find((li) => li.innerText.includes('not available')).click()`); await sleep(150);
    if ((await ev(`${S(slot)}.value`)) !== "" || !(await ev(`!!${LIST(slot)}`))) problem(`party hall time slot ${tag}: a slot that is not available could be chosen`);
    await key("Escape");
    await check(`party hall time slot ${tag}`, slot, { pick: { label: free, value: freeValue } });

    if (problems.length === before) pass(`${tag}: Menu sort, Book a Table occasion and Party Hall time slot open the styled list (never the browser's), stay on screen${w < 768 ? " and open upwards when there is no room below" : ""}, mark the selection, close on Escape / outside click, and work by mouse and keyboard; axe clean`);
  }

  // Reduced motion: the list appears without animation.
  await page.viewport(390, 780);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.go(`${BASE}/party-hall?date=${DAY}`, 2000);
  await page.waitFor(`document.querySelectorAll('[data-hall-form] select option').length === 3`, "hall slots");
  const rs = "#" + (await ev(`CSS.escape(document.querySelector('[data-hall-form] select').id)`));
  await hydrated(rs);
  await mouseDown(TRIGGER(rs)); await page.waitFor(`!!${LIST(rs)}`, "list (reduced motion)");
  const anim = await ev(`(() => { const s = getComputedStyle(${LIST(rs)}); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01; })()`);
  if (anim) problem("reduced motion: the list still animates"); else pass("reduced motion: the list opens without animation");
  await page.send("Emulation.setEmulatedMedia", { features: [] });

  const errors = page.errors.filter((e) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource|401/.test(String(e)));
  if (errors.length) problem("console errors: " + errors.slice(0, 4).join(" | ").slice(0, 600)); else pass("no browser console errors");
} finally {
  await page.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problems; screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
