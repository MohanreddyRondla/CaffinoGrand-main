// Phase 9.5 Step 9: motion and interaction-state probe. Runs ONLY against an isolated test database (E2E_DB,
// enforced by fixtures.mjs) and the API started on that database. Temporary "E2E" dishes and staff are created
// for the run and removed afterwards; online ordering is switched on for the run (badge bump) and restored.
//
// For each overlay (customer menu drawer, admin drawer, account dropdown, log-out confirmation) it samples the
// computed opacity / translate of the element and its backdrop on every animation frame while it opens and
// closes, with normal motion and with prefers-reduced-motion: reduce. It also measures the food-card hover
// state and the cart-badge bump after "Add to Cart".
//
// Usage: E2E_DB=caffino_grand_e2e node e2e/motion-check.mjs <outDir> [--assert]
//   Without --assert it only records (used for the "before" build); with --assert it fails on:
//   - normal motion: an overlay that appears or disappears with no transition, or takes longer than 300 ms;
//   - reduced motion: any overlay frame with opacity < 1 or a translate, or any badge scale.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupMenu, cleanupStaff, E2E_MANAGER, E2E_STAFF_PASSWORD, openOrdering, restoreOrdering, seedMenu, seedStaff } from "./fixtures.mjs";

const args = process.argv.slice(2);
const strict = args.includes("--assert");
const [outDir = "../../docs/design/screenshots/phase-9.5-step-9/motion"] = args.filter((a) => !a.startsWith("--"));
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";

const report = { strict, overlays: [], hover: [], badge: [], problems: [] };
const problem = (s) => { report.problems.push(s); console.log("PROBLEM " + s); };
const pass = (s) => console.log("PASS " + s);

// In-page sampler: records computed style of the element returned by getEl on every frame for `ms`.
const SAMPLER = `window.__sample = (getEl, ms) => new Promise((res) => {
  const out = []; const t0 = performance.now(); let el = null;
  const tick = () => {
    el = el || getEl();
    if (el) {
      const s = getComputedStyle(el);
      out.push({ t: Math.round(performance.now() - t0), o: +s.opacity, tr: s.translate, sc: s.scale,
        bd: el.tagName === 'DIALOG' ? +getComputedStyle(el, '::backdrop').opacity : null,
        shown: el.getClientRects().length > 0 && s.visibility !== 'hidden' && s.display !== 'none' });
    }
    if (performance.now() - t0 < ms) requestAnimationFrame(tick); else res(out);
  };
  requestAnimationFrame(tick);
}); true`;

const still = (f) => f.o === 1 && (f.tr === "none" || /^0px( 0px)?$/.test(f.tr)) && (f.sc === "none" || f.sc === "1") && (f.bd === null || f.bd === 1);

/** Summarises frames of an opening (or closing) overlay. */
function summarise(frames, closing) {
  const visible = frames.filter((f) => f.shown);
  if (!visible.length) return { frames: frames.length, animated: false, settledMs: 0, minOpacity: closing ? 0 : null };
  const moving = visible.filter((f) => !still(f));
  const last = moving.length ? moving[moving.length - 1].t : 0;
  return {
    frames: frames.length,
    animated: moving.length > 0,
    settledMs: closing ? (visible[visible.length - 1].t) : last,
    minOpacity: Math.min(...visible.map((f) => f.o)),
    firstFrame: visible[0],
    translates: [...new Set(visible.map((f) => f.tr))].slice(0, 4),
  };
}

async function overlay(page, name, open, getEl, close, reduced) {
  await page.eval(SAMPLER);
  const opening = await page.eval(`(() => { ${open}; return __sample(() => ${getEl}, 500); })()`);
  await sleep(200);
  const closing = await page.eval(`(() => { const el = ${getEl}; ${close}; return __sample(() => el, 500); })()`);
  const o = summarise(opening, false), c = summarise(closing, true);
  report.overlays.push({ name, reduced, open: o, close: c });
  console.log(`${reduced ? "reduced" : "normal "} ${name}: open animated=${o.animated} settled=${o.settledMs}ms minOpacity=${o.minOpacity} · close animated=${c.animated} visibleFor=${c.settledMs}ms`);
  if (!strict) return;
  if (reduced) {
    if (o.animated || c.animated) problem(`${name}: moves or fades with reduced motion ${JSON.stringify({ o: o.firstFrame, c: c.firstFrame })}`);
    else pass(`reduced motion: ${name} appears and disappears without animation`);
  } else {
    if (!o.animated) problem(`${name}: no enter transition`);
    if (o.settledMs > 300) problem(`${name}: enter takes ${o.settledMs}ms`);
    if (c.settledMs > 300) problem(`${name}: exit takes ${c.settledMs}ms`);
    if (o.animated && o.settledMs <= 300 && c.settledMs <= 300) pass(`${name}: enter ${o.settledMs}ms, exit ${c.animated ? c.settledMs + "ms" : "instant"}`);
  }
}

/** Screenshot in the middle of an enter transition: animations slowed 10× so the frame can be caught. */
async function midShot(page, name, open, after = 700) {
  await page.send("Animation.enable");
  await page.send("Animation.setPlaybackRate", { playbackRate: 0.1 });
  await page.eval(`(() => { ${open}; return true; })()`);
  await sleep(after);
  writeFileSync(join(outDir, name + ".png"), await page.screenshot());
  await page.send("Animation.setPlaybackRate", { playbackRate: 1 });
  await sleep(400);
}

const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(b => b.innerText.trim().startsWith(${JSON.stringify(text)}) || (b.getAttribute('aria-label') || '').startsWith(${JSON.stringify(text)}))`;

let page, before;
try {
  seedMenu();
  seedStaff();
  before = openOrdering();
  pass("isolated database " + process.env.E2E_DB + ": E2E dishes and staff seeded; online ordering on for the run");
  page = await launch(9341);
  const ev = (e) => page.eval(e);
  // Records every badge-bump animation from the first moment of each page load (catches a bump on hydration).
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__bumps = 0; document.addEventListener('animationstart', (e) => { if (e.animationName === 'badge-bump') window.__bumps++; }, true);" });
  const reduce = (on) => page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: on ? "reduce" : "no-preference" }] });

  // ---------- Customer: menu drawer (390), food card hover and cart badge (1440) ----------
  for (const reduced of [false, true]) {
    await reduce(reduced);
    await page.viewport(390, 844);
    await page.go(BASE + "/", 2500);
    await page.waitFor(`!!(${byText("button", "Open menu")})`, "menu button");
    await overlay(page, "customer menu drawer (390)", `${byText("button", "Open menu")}.click()`, `document.querySelector('dialog[open]')`,
      `el.querySelector('button[aria-label=Close]').click()`, reduced);
    if (!reduced) await midShot(page, "customer-menu-drawer-opening-390", `${byText("button", "Open menu")}.click()`);
    await ev(`document.querySelector('dialog[open] button[aria-label=Close]')?.click()`);
    await sleep(400);

    await page.viewport(1440, 900);
    await page.go(BASE + "/menu", 2500);
    await page.waitFor(`!!(${byText("main button", "Add to Cart: E2E Test Lassi")}) && !(${byText("main button", "Add to Cart: E2E Test Lassi")}).disabled`, "menu with E2E dish", 20000);
    const card = await ev(`(() => { const a = (${byText("main button", "Add to Cart: E2E Test Lassi")}).closest('article'); a.scrollIntoView({ block: 'center' }); const b = a.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + 40 }; })()`);
    const rest = await ev(`(() => { const s = getComputedStyle((${byText("main button", "Add to Cart: E2E Test Lassi")}).closest('article')); return { tr: s.translate, sh: s.boxShadow }; })()`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: card.x, y: card.y });
    await sleep(500);
    const hovered = await ev(`(() => { const s = getComputedStyle((${byText("main button", "Add to Cart: E2E Test Lassi")}).closest('article')); return { tr: s.translate, sh: s.boxShadow }; })()`);
    if (!reduced) writeFileSync(join(outDir, "food-card-hover-1440.png"), await page.screenshot());
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
    report.hover.push({ reduced, rest, hovered });
    console.log(`${reduced ? "reduced" : "normal "} food card hover: translate ${rest.tr} → ${hovered.tr}; shadow changes=${rest.sh !== hovered.sh}`);
    if (strict && reduced && hovered.tr !== "none" && hovered.tr !== rest.tr) problem("food card lifts with reduced motion");
    if (strict && !reduced && rest.sh === hovered.sh) problem("food card has no hover feedback");

    await ev(SAMPLER);
    const bump = await ev(`(() => { (${byText("main button", "Add to Cart: E2E Test Lassi")}).click(); return __sample(() => document.querySelector('header a[href="/cart"] [aria-label$=items]'), 600); })()`);
    const scales = [...new Set(bump.map((f) => f.sc))];
    report.badge.push({ reduced, scales });
    console.log(`${reduced ? "reduced" : "normal "} cart badge after Add to Cart: scales ${scales.join(", ")}`);
    if (strict && reduced && scales.some((s) => s !== "none" && s !== "1")) problem("badge bumps with reduced motion");
    if (strict && !reduced && !scales.some((s) => s !== "none" && s !== "1")) problem("badge does not bump after Add to Cart");
    // The stored cart count appears on the next page load without a bump.
    await page.go(BASE + "/menu", 3000);
    const onLoad = await ev(`({ bumps: window.__bumps, badge: document.querySelector('header a[href="/cart"] [aria-label$=items]')?.innerText })`);
    report.badge.push({ reduced, onLoad });
    console.log(`${reduced ? "reduced" : "normal "} cart badge on page load (count ${onLoad.badge}): ${onLoad.bumps} bump(s)`);
    if (strict && onLoad.bumps) problem("badge bumps on page load");
    await ev(`localStorage.clear()`);
  }

  // ---------- Manager: account dropdown, log-out confirmation (1440), admin drawer (390) ----------
  await reduce(false);
  await page.viewport(1440, 900);
  await page.go(BASE + "/admin/login", 2000);
  await page.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "login form");
  for (const [sel, value] of [["#email", E2E_MANAGER], ["#password", E2E_STAFF_PASSWORD]]) {
    await ev(`document.querySelector('${sel}').focus()`);
    await page.send("Input.insertText", { text: value });
  }
  await ev(`${byText("button", "Sign in")}.click()`);
  await page.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "manager signed in", 30000);
  for (const reduced of [false, true]) {
    await reduce(reduced);
    await page.viewport(1440, 900);
    await page.go(BASE + "/admin", 2500);
    await page.waitFor(`!!document.querySelector('[aria-label^="Account menu"]')`, "account menu button");
    await overlay(page, "account dropdown (1440)", `document.querySelector('[aria-label^="Account menu"]').click()`, `document.querySelector('[role=menu]')`,
      `document.querySelector('[aria-label^="Account menu"]').click()`, reduced);
    await sleep(300);
    const openLogout = `document.querySelector('[aria-label^="Account menu"]').click(); setTimeout(() => ${byText("[role=menuitem]", "Log out")}.click(), 50)`;
    await overlay(page, "log-out confirmation (1440)", openLogout, `document.querySelector('dialog[open]')`,
      `${byText("dialog[open] button", "Cancel")}.click()`, reduced);
    if (!reduced) {
      await sleep(400);
      await midShot(page, "account-dropdown-opening-1440", `document.querySelector('[aria-label^="Account menu"]').click()`, 500);
      await ev(`document.querySelector('[aria-label^="Account menu"]').click()`);
      await sleep(400);
      await midShot(page, "logout-confirm-opening-1440", openLogout, 900);
      await ev(`${byText("dialog[open] button", "Cancel")}?.click()`);
      await sleep(400);
    }
    await page.viewport(390, 844);
    await page.go(BASE + "/admin", 2500);
    await page.waitFor(`!!document.querySelector('[aria-label="Open admin menu"]')`, "admin menu button");
    await overlay(page, "admin drawer (390)", `document.querySelector('[aria-label="Open admin menu"]').click()`, `document.querySelector('dialog[open]')`,
      `el.querySelector('button[aria-label=Close]').click()`, reduced);
    if (!reduced) {
      await sleep(400);
      await midShot(page, "admin-drawer-opening-390", `document.querySelector('[aria-label="Open admin menu"]').click()`);
      await ev(`document.querySelector('dialog[open] button[aria-label=Close]')?.click()`);
      await sleep(400);
    }
  }
  await reduce(false);
  await ev(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } }).catch(() => {})`);
} catch (e) {
  problem("run failed: " + e.message);
} finally {
  await page?.close();
  try { if (before !== undefined) restoreOrdering(before); } catch (e) { problem("restore ordering: " + e.message); }
  try { cleanupStaff(); cleanupMenu(); } catch (e) { problem("cleanup: " + e.message); }
  writeFileSync(join(outDir, "motion-report.json"), JSON.stringify(report, null, 2));
}
if (report.problems.length) { console.log(`DONE with ${report.problems.length} problem(s)`); process.exit(strict ? 1 : 0); }
console.log("DONE: motion checks passed" + (strict ? "" : " (record only)"));
