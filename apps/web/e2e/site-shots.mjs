// Screenshots of the customer website for before / after comparison, plus basic health checks.
// Read-only: every non-GET request to the API is blocked and the visitor is signed out.
//
// Usage: node e2e/site-shots.mjs <label> [screenshot-dir] [--check]
//   <label>   e.g. "before" or "after" (file name prefix)
//   --check   also verify every route at seven widths: no sideways overflow, no console errors,
//             nothing left invisible by a scroll animation, and reduced-motion behaviour.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const args = process.argv.slice(2);
const check = args.includes("--check");
const [label = "shot", OUT = "../../docs/design/screenshots/customer-animations"] = args.filter((a) => !a.startsWith("--"));
mkdirSync(OUT, { recursive: true });

const ROUTES = [["home", "/"], ["menu", "/menu"], ["about", "/about"], ["contact", "/contact"], ["book-a-table", "/book-a-table"], ["party-hall", "/party-hall"], ["cart", "/cart"], ["login", "/login"], ["privacy", "/privacy"]];
// --check covers phones from 320px up (320, 344 fold, 360, 375, 390, 412, 430, 480, 540), then tablet to large desktop.
const WIDTHS = check ? [320, 344, 360, 375, 390, 412, 430, 480, 540, 768, 1024, 1440, 1920] : [390, 1440];

let passed = 0; const problems = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

const page = await launch(9359);
await page.send("Fetch.enable", { patterns: [{ urlPattern: "http://localhost:8080/*" }] });
page.on("Fetch.requestPaused", ({ requestId, request }) =>
  request.method === "GET" || request.method === "OPTIONS" ? page.send("Fetch.continueRequest", { requestId }) : page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }));
const ev = (e) => page.eval(e);

/** Scrolls through the whole page in steps (as a visitor would), so scroll-triggered content is reached. */
async function scrollThrough() {
  const h = await ev("document.documentElement.scrollHeight");
  const step = Math.round((await ev("innerHeight")) * 0.7);
  for (let y = 0; y < h; y += step) { await ev(`window.scrollTo(0, ${y})`); await sleep(140); }
  await ev("window.scrollTo(0, document.documentElement.scrollHeight)"); await sleep(900);
}
const hiddenLeft = () => ev(`[...document.querySelectorAll('[data-reveal]')].filter((e) => e.getClientRects().length && (getComputedStyle(e).opacity !== '1' || [...e.querySelectorAll('.reveal-word')].some((w) => getComputedStyle(w).opacity !== '1'))).map((e) => (e.innerText || e.tagName).trim().slice(0, 40))`);

try {
  for (const w of WIDTHS) {
    await page.viewport(w, w < 768 ? 800 : 900);
    const before = problems.length;
    for (const [name, path] of ROUTES) {
      const errorsBefore = page.errors.length;
      await page.go(BASE + path, 2500);
      await page.waitFor(`document.readyState === 'complete' && !!document.querySelector('main')`, path, 60000);
      await sleep(1300); // hero entrance finished
      if (!check || [390, 1440].includes(w)) writeFileSync(join(OUT, `${label}-${name}-${w}-top.png`), await page.screenshot(false));
      if (check) {
        const top = await ev(`({ overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, h1: [...document.querySelectorAll('h1')].filter((h) => h.getClientRects().length).map((h) => getComputedStyle(h).opacity)[0] ?? null })`);
        if (top.overflow) problem(`${w}px ${path}: the page scrolls sideways`);
        if (top.h1 !== null && top.h1 !== "1") problem(`${w}px ${path}: the main heading is not fully visible after the entrance (${top.h1})`);
      }
      await scrollThrough();
      if (check) {
        const left = await hiddenLeft();
        if (left.length) problem(`${w}px ${path}: still invisible after scrolling through: ${JSON.stringify(left.slice(0, 4))}`);
        if (await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth + 1`)) problem(`${w}px ${path}: sideways overflow after scrolling`);
        const errs = page.errors.slice(errorsBefore).filter((e) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource|401/.test(String(e)));
        if (errs.length) problem(`${w}px ${path}: console error: ${String(errs[0]).slice(0, 200)}`);
      }
      if (name === "home" && (!check || [390, 1440].includes(w))) {
        // The whole homepage after it has been scrolled through (everything revealed).
        const full = await page.screenshot(true);
        writeFileSync(join(OUT, `${label}-home-${w}-full.png`), full);
      }
    }
    if (check && problems.length === before) pass(`${w}px: all ${ROUTES.length} customer routes load without sideways overflow or console errors; every heading and section is visible after scrolling through`);
  }

  if (check) {
    // Scroll reveals: below-the-fold content waits, then appears once, and does not replay.
    await page.viewport(1440, 900);
    await page.go(BASE + "/", 2500); await sleep(1500);
    const waiting = await ev(`document.querySelectorAll('[data-reveal-state="pending"]').length`);
    await scrollThrough();
    const afterDown = await ev(`({ pending: document.querySelectorAll('[data-reveal-state="pending"]').length, shown: document.querySelectorAll('[data-reveal-state="shown"]').length })`);
    await ev("window.scrollTo(0, 0)"); await sleep(600);
    const afterUp = await ev(`document.querySelectorAll('[data-reveal-state="pending"]').length`);
    if (waiting === 0) problem("homepage: nothing below the fold waits for a scroll reveal");
    else if (afterDown.pending || afterUp) problem(`homepage: reveals did not finish or replayed ${JSON.stringify({ waiting, afterDown, afterUp })}`);
    else pass(`homepage: ${waiting} below-the-fold blocks wait, all ${afterDown.shown} appear while scrolling down, none replays when scrolling back up`);

    // Reduced motion: nothing is hidden and nothing animates.
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    for (const path of ["/", "/menu", "/about", "/party-hall"]) {
      await page.go(BASE + path, 2500); await sleep(600);
      const r = await ev(`({ pending: document.querySelectorAll('[data-reveal-state="pending"]').length,
        invisible: [...document.querySelectorAll('main *, header *')].filter((e) => e.getClientRects().length && getComputedStyle(e).opacity === '0' && !e.closest('select') && e.tagName !== 'SELECT').length,
        moving: [...document.querySelectorAll('body *')].filter((e) => { const s = getComputedStyle(e); return (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01) || parseFloat(s.transitionDuration) > 0.01; }).length })`);
      if (r.pending || r.invisible || r.moving) problem(`reduced motion ${path}: ${JSON.stringify(r)}`);
    }
    if (!problems.some((p) => p.startsWith("reduced motion"))) pass("reduced motion: on /, /menu, /about and /party-hall nothing is hidden, waiting or animated");
    await page.send("Emulation.setEmulatedMedia", { features: [] });

    // Mobile navigation drawer.
    await page.viewport(390, 800);
    await page.go(BASE + "/", 2500); await sleep(1200);
    await page.waitFor(`(() => { const b = document.querySelector('button[aria-label="Open menu"]'); return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps')); })()`, "header hydration", 40000);
    await ev(`document.querySelector('button[aria-label="Open menu"]').click()`);
    await page.waitFor(`!!document.querySelector('dialog[open]')`, "mobile menu");
    await sleep(500);
    writeFileSync(join(OUT, `${label}-mobile-menu-390.png`), await page.screenshot(false));
    const links = await ev(`[...document.querySelectorAll('dialog[open] a')].map((a) => a.getAttribute('href'))`);
    for (const href of ["/menu", "/book-a-table", "/party-hall", "/about", "/contact"]) if (!links.includes(href)) problem(`mobile menu: no link to ${href}`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(500);
    if (await ev(`!!document.querySelector('dialog[open]')`)) problem("mobile menu: Escape does not close it");
    if (!problems.some((p) => p.startsWith("mobile menu"))) pass("mobile navigation drawer opens with every section link and closes on Escape");
  }
} finally {
  await page.close();
}
console.log(`\n${check ? `${passed} checks passed, ${problems.length} problems; ` : ""}screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
