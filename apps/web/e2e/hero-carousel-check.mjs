// Homepage hero carousel in a real browser. Read-only: it only loads the homepage.
//   node e2e/hero-carousel-check.mjs        (site on http://localhost:3000)
// At 1440, 768 and 375px: the three photos load and fill the box (object-fit: cover), the box keeps the hero's
// size and 24px corners, the slide changes by itself, waits while hovered, arrows and dots work, a touch swipe
// works on the phone size, there is no sideways scroll and no layout shift; then reduced motion (no auto-advance).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";
const BASE = process.env.WEB_URL || "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "design", "screenshots", "hero-carousel"); mkdirSync(OUT, { recursive: true });
const problems = []; const problem = (m) => { problems.push(m); console.log("  PROBLEM " + m); };
const page = await launch(9407); const ev = (e) => page.eval(e);
const C = `document.querySelector('[aria-roledescription="carousel"][aria-label="Caffino Grand highlights"]')`;
const active = () => ev(`[...${C}.querySelectorAll('[aria-roledescription="slide"]')].findIndex((s) => s.getAttribute('aria-hidden') !== 'true') + 1`);
try {
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}" });
  for (const [w, h] of [[1440, 900], [768, 1024], [375, 812]]) {
    await page.viewport(w, h); await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: h - 5 });
    // Wait until the carousel is interactive (React has attached), so the timing below starts from a running slideshow.
    await page.go(BASE + "/", 3000); await page.waitFor(`!!${C} && ${C}.querySelector('img')?.complete && Object.keys(${C}).some((k) => k.startsWith('__reactProps'))`, "hero", 90000); await sleep(600);
    const first = await active();
    const m = JSON.parse(await ev(`(() => { const c = ${C}; const r = c.getBoundingClientRect(); const cs = getComputedStyle(c); const h1 = document.querySelector('main h1').getBoundingClientRect(); const btn = [...document.querySelectorAll('main a')].find((a) => a.textContent.includes('Book Party Hall')).getBoundingClientRect();
      return JSON.stringify({ w: Math.round(r.width), h: Math.round(r.height), radius: cs.borderTopLeftRadius, shadow: cs.boxShadow !== 'none', fits: [...c.querySelectorAll('img')].map((i) => getComputedStyle(i).objectFit), side: r.left > h1.right - 4 ? 'right of the text' : r.top >= btn.bottom - 2 ? 'under the text and buttons' : 'overlapping', dots: c.querySelectorAll('[aria-label^="Slide "]').length, goldDot: getComputedStyle(c.querySelector('[aria-current="true"] span')).backgroundColor, arrows: c.querySelectorAll('[aria-label="Previous slide"], [aria-label="Next slide"]').length, scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth, heading: document.querySelector('main h1').textContent.trim(), cta: [...document.querySelectorAll('main section')][0].querySelectorAll('a').length }); })()`));
    await sleep(5200);
    const second = await active();
    // hover: it must wait
    const box = JSON.parse(await ev(`JSON.stringify((() => { const r = ${C}.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })())`));
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y }); await sleep(300);
    const held = await active(); await sleep(5600); const stillHeld = await active();
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: h - 5 }); await sleep(5400);
    const resumed = await active();
    await ev(`${C}.querySelector('[aria-label="Next slide"]').click()`); await sleep(1100); const afterNext = await active();
    await ev(`${C}.querySelector('[aria-label^="Slide 1"]').click()`); await sleep(1100); const afterDot = await active();
    const loaded = await ev(`[...${C}.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth > 0).length`);
    const cls = await ev("+window.__cls.toFixed(4)");
    console.log(`${w}px: carousel ${m.w}x${m.h}, radius ${m.radius}, ${m.side}; ${m.dots} dots, ${m.arrows} arrows; auto ${first}->${second}; hovered ${held}->${stillHeld}; resumed ->${resumed}; next ->${afterNext}; dot ->${afterDot}; photos loaded ${loaded}/3; scroll-x ${m.scrollX}; CLS ${cls}`);
    if (m.radius !== "24px" || !m.shadow) problem(`${w}px: corners ${m.radius}, shadow ${m.shadow}`);
    if (m.fits.some((f) => f !== "cover")) problem(`${w}px: object-fit ${m.fits}`);
    if (m.dots !== 3 || m.arrows !== 2) problem(`${w}px: ${m.dots} dots, ${m.arrows} arrows`);
    if (m.goldDot !== "rgb(251, 208, 52)") problem(`${w}px: the current dot is ${m.goldDot}, not brand gold`);
    if ((w >= 1280 && m.side !== "right of the text") || (w < 1280 && m.side !== "under the text and buttons")) problem(`${w}px: carousel is ${m.side}`);
    if (m.heading !== "A Grand Dining Experience in Karimnagar" || m.cta < 3) problem(`${w}px: hero heading or buttons changed: ${m.heading}, ${m.cta} links`);
    if (second === first) problem(`${w}px: the slide did not change by itself in 5.2s`);
    if (stillHeld !== held) problem(`${w}px: the slide changed while the pointer was over it`);
    if (resumed === stillHeld) problem(`${w}px: it did not resume after the pointer left`);
    if (afterDot !== 1) problem(`${w}px: the first dot did not show slide 1`);
    if (afterNext === resumed) problem(`${w}px: the Next arrow did not change the slide`);
    if (loaded !== 3) problem(`${w}px: ${loaded}/3 photos loaded`);
    if (m.scrollX > 1) problem(`${w}px: scrolls sideways by ${m.scrollX}px`);
    if (cls > 0.1) problem(`${w}px: layout shift ${cls}`);
    for (let i = 1; i <= 3; i++) { await ev(`${C}.querySelector('[aria-label^="Slide ${i}"]').click()`); await sleep(1300); writeFileSync(join(OUT, `${w}-slide-${i}.png`), await page.screenshot(false)); }
  }
  // touch swipe at phone size
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await page.go(BASE + "/", 3000); await page.waitFor(`!!${C}`, "hero", 90000); await sleep(1500);
  await ev(`${C}.querySelector('[aria-label^="Slide 1"]').click()`); await sleep(600);
  const r = JSON.parse(await ev(`JSON.stringify((() => { const b = ${C}.getBoundingClientRect(); return { x: Math.round(b.left + b.width * 0.75), y: Math.round(b.top + b.height * 0.4), x2: Math.round(b.left + b.width * 0.25) }; })())`));
  await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r.x, y: r.y }] });
  for (let i = 1; i <= 5; i++) await page.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: r.x - (r.x - r.x2) * i / 5, y: r.y }] });
  await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(900);
  const swiped = await active();
  console.log(`375px touch: swipe left from slide 1 -> slide ${swiped}`);
  if (swiped !== 2) problem(`a swipe left from slide 1 showed slide ${swiped}`);
  // reduced motion
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.go(BASE + "/", 3000); await page.waitFor(`!!${C}`, "hero", 90000); await sleep(1200);
  const a = await active(); await sleep(6000); const b = await active();
  const pause = await ev(`!!${C}.querySelector('[aria-label$="slideshow"]')`);
  console.log(`reduced motion: slide ${a} -> ${b} after 6s; pause button shown: ${pause}`);
  if (a !== b || pause) problem(`reduced motion: advanced ${a}->${b}, pause button ${pause}`);
} finally { await page.close(); }
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nNo problems found.");
process.exit(problems.length ? 1 : 0);
