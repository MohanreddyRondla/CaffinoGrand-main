// Motion on phones and tablets (touch, no hover). Read-only: it only loads the homepage.
//   node e2e/mobile-motion-check.mjs        (site on http://localhost:3000)
// At 320, 360, 375, 390, 412, 430 and 768px, with touch emulation, it checks that: scroll reveals wait and then
// play; card rows rise in one card after another; a pressed card lifts and its photo zooms; category tiles and
// offer cards respond to a press; the hero entrance and photo fades run; nothing stays hidden; no sideways scroll.
// It also confirms the venue photos load and the map draws. Screenshots: docs/design/screenshots/mobile-motion/.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.WEB_URL || "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "design", "screenshots", "mobile-motion"); mkdirSync(OUT, { recursive: true });
const problems = []; const problem = (w, m) => { problems.push(`${w}px: ${m}`); console.log(`  PROBLEM ${m}`); };
const page = await launch(9387); const ev = (e) => page.eval(e);
try {
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__an = new Set(); window.__rows = {}; window.__rev = 0;
    document.addEventListener('animationstart', (e) => window.__an.add(e.animationName), true);
    document.addEventListener('transitionstart', (e) => { const t = e.target; if (!t.closest) return; if (t.matches('[data-reveal]')) window.__rev++; const li = t.closest('.carousel-track > li'); if (li && t === li && e.propertyName === 'translate') { const k = li.parentElement.getAttribute('aria-label'); (window.__rows[k] ??= []).push([[...li.parentElement.children].indexOf(li), Math.round(performance.now())]); } }, true);` });
  for (const [w, h] of [[320, 640], [360, 780], [375, 812], [390, 844], [412, 915], [430, 932], [768, 1024]]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await page.go(`${BASE}/`, 3000);
    await page.waitFor(`document.readyState === 'complete' && document.querySelectorAll('main article').length > 10`, "home", 90000);
    // The sections below the hero arrive and hydrate a moment after the first cards: wait for them to register.
    try { await page.waitFor(`document.querySelectorAll('[data-reveal-state="pending"]').length > 5`, "reveals registered", 20000); } catch {}
    await sleep(800);
    const start = JSON.parse(await ev(`JSON.stringify({ coarse: matchMedia('(pointer: coarse)').matches, hover: matchMedia('(hover: hover)').matches, pending: document.querySelectorAll('[data-reveal-state="pending"]').length, hero: ['hero-in', 'word-in', 'hero-image-in'].filter((a) => window.__an.has(a)).length })`));
    const total = await ev("document.documentElement.scrollHeight");
    for (let y = 0; y < total; y += 260) { await ev(`window.scrollTo(0, ${y})`); await sleep(220); }
    try { await page.waitFor(`document.querySelector('[data-map-state]')?.dataset.mapState === "ready"`, "map tiles", 25000); } catch {}
    await sleep(1500);
    const end = JSON.parse(await ev(`(() => { const rows = Object.entries(window.__rows).map(([k, v]) => { const first = {}; for (const [i, t] of v) first[i] ??= t; /* the stagger itself is read from the styles (event times bunch up on a busy machine) */ const lis = [...document.querySelectorAll('ul[aria-label=' + JSON.stringify(k) + '] > li')].slice(0, 3).map((l) => parseFloat(getComputedStyle(l).transitionDelay) * 1000); return { k, cards: Object.keys(first).length, staggered: lis.length < 2 || lis.every((d, i) => Math.round(d) === i * 70) }; });
      return JSON.stringify({ shown: document.querySelectorAll('[data-reveal-state="shown"]').length, pending: document.querySelectorAll('[data-reveal-state="pending"]').length, revealTransitions: window.__rev, rows,
        hiddenCards: [...document.querySelectorAll('.carousel-track > li')].filter((l) => getComputedStyle(l).opacity !== '1').length, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        photos: [...document.querySelectorAll('img[src*="venue"]')].filter((i) => i.complete && i.naturalWidth > 0).length, map: document.querySelector('[data-map-state]')?.dataset.mapState, tiles: document.querySelectorAll('img.leaflet-tile-loaded').length, pins: document.querySelectorAll('.leaflet-marker-icon').length }); })()`));
    // Press a card (finger down, held): it must lift and its photo zoom.
    await ev(`document.querySelector('ul[aria-label="Bestsellers"]').scrollIntoView({ block: 'center' })`); await sleep(700);
    // The pressed state (:active) is forced through the browser's style engine, as a held finger sets it.
    await page.send("DOM.enable"); await page.send("CSS.enable");
    const { root } = await page.send("DOM.getDocument", { depth: 0 });
    const { nodeId } = await page.send("DOM.querySelector", { nodeId: root.nodeId, selector: 'ul[aria-label="Bestsellers"] article' });
    await page.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["active"] }); await sleep(900);
    const press = JSON.parse(await ev(`(() => { const a = document.querySelector('ul[aria-label="Bestsellers"] article'); return JSON.stringify({ translate: getComputedStyle(a).translate, shadow: getComputedStyle(a, '::after').opacity, scale: getComputedStyle(a.querySelector('img')).scale }); })()`));
    if (w === 390) writeFileSync(join(OUT, "390-card-pressed.png"), await page.screenshot(false));
    await page.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] }); await sleep(300);
    console.log(`\n${w}px  touch ${start.coarse}, hover ${start.hover}`);
    console.log(`  waiting below the fold at load: ${start.pending}; hero entrance animations: ${start.hero}/3; revealed on scroll: ${end.shown} (transitions ${end.revealTransitions}); still hidden: ${end.pending + end.hiddenCards}`);
    console.log(`  card rows that rose in: ${end.rows.length} (${end.rows.filter((r) => r.staggered).length} one card after another); pressed card: translate ${press.translate}, shadow ${press.shadow}, photo scale ${press.scale}`);
    console.log(`  sideways scroll ${end.overflow}; venue photos loaded ${end.photos}; map ${end.map}, tiles ${end.tiles}, pins ${end.pins}`);
    if (start.hover || !start.coarse) problem(w, "touch emulation is not active");
    if (start.pending < 5) problem(w, `only ${start.pending} reveals were waiting at load`);
    if (start.hero < 3) problem(w, `hero entrance ran ${start.hero}/3 animations`);
    if (end.shown < start.pending) problem(w, `${start.pending - end.shown} reveals did not play`);
    if (end.pending || end.hiddenCards) problem(w, `${end.pending + end.hiddenCards} element(s) still hidden after scrolling`);
    if (end.rows.length < 6) problem(w, `only ${end.rows.length} card rows animated in`);
    if (end.rows.some((r) => !r.staggered)) problem(w, `rows without a stagger: ${end.rows.filter((r) => !r.staggered).map((r) => r.k)}`);
    if (press.translate !== "0px -2px" || press.shadow !== "1" || press.scale !== "1.05") problem(w, `pressed card did not respond: ${JSON.stringify(press)}`);
    if (end.overflow > 1) problem(w, `page scrolls sideways by ${end.overflow}px`);
    if (end.photos < 2) problem(w, `venue photos loaded: ${end.photos}`);
    if (end.map !== "ready" || !end.tiles) problem(w, `map is ${end.map} with ${end.tiles} tiles`);
    if (w === 390 || w === 768) for (const [name, sel] of [["bookings", 'section[aria-label="Bookings"]'], ["map", "#visit-us"]]) { await ev(`document.querySelector('${sel}').closest('section').scrollIntoView({ block: 'start' }); window.scrollBy(0, -64)`); await sleep(1500); writeFileSync(join(OUT, `${w}-${name}.png`), await page.screenshot(false)); }
  }
  // Venue photos on their own pages, desktop width.
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  for (const [name, path, sel] of [["home-bookings", "/", 'section[aria-label="Bookings"]'], ["home-map", "/", "#visit-us"], ["party-hall", "/party-hall", null], ["about", "/about", null]]) {
    await page.go(BASE + path, 4000); await sleep(2500);
    if (sel) { await page.waitFor(`!!document.querySelector('${sel}')`, sel, 60000); await ev(`document.querySelector('${sel}').closest('section').scrollIntoView({ block: 'start' }); window.scrollBy(0, -88)`); await sleep(3500); }
    const ok = await ev(`[...document.querySelectorAll('img[src*="venue"]')].filter((i) => i.complete && i.naturalWidth > 0).length`);
    console.log(`1440 ${path}${sel ? " " + sel : ""}: venue photos loaded ${ok}`);
    if (!ok) problem(1440, `${path}: no venue photo loaded`);
    writeFileSync(join(OUT, `1440-${name}.png`), await page.screenshot(false));
  }
} finally { await page.close(); }
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nNo problems found.");
process.exit(problems.length ? 1 : 0);
