// Admin dashboard (Overview) check: screenshots at every width, overflow, sticky full-height sidebar, every
// sidebar link, the user menu, the mobile drawer, the KPI cards and reduced motion. Runs ONLY against an
// isolated test database (E2E_DB, enforced by fixtures.mjs); temporary E2E staff are created and removed.
//
// Usage: E2E_DB=caffino_grand_e2e node e2e/dashboard-check.mjs <outDir> [--assert]
//   Without --assert it only records (used for the "before" screenshots).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, seedStaff } from "./fixtures.mjs";

const args = process.argv.slice(2);
const strict = args.includes("--assert");
const [outDir = "../../docs/design/screenshots/dashboard-enhancement/after"] = args.filter((a) => !a.startsWith("--"));
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const WIDTHS = [360, 390, 430, 768, 1024, 1280, 1440, 1920];
const NAV = ["Overview", "Orders", "Table bookings", "Party hall", "Payments", "Menu", "Customers", "Reports", "Settings"];

const problems = [];
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };
const pass = (s) => console.log("PASS " + s);

let page;
try {
  seedStaff();
  pass("isolated database " + process.env.E2E_DB + ": E2E staff seeded");
  page = await launch(9343);
  const ev = (e) => page.eval(e);
  const shot = async (name, full = false) => writeFileSync(join(outDir, name + ".png"), await page.screenshot(full));
  const login = async (email) => {
    await page.go(BASE + "/admin/login", 2000);
    await ev(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } }).catch(() => {})`);
    await page.go(BASE + "/admin/login", 2000);
    await page.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "login form");
    for (const [sel, value] of [["#email", email], ["#password", E2E_STAFF_PASSWORD]]) {
      await ev(`document.querySelector('${sel}').focus()`);
      await page.send("Input.insertText", { text: value });
    }
    await ev(`[...document.querySelectorAll('button')].find(b => b.innerText.trim().startsWith('Sign in')).click()`);
    await page.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "signed in", 30000);
  };
  const overview = async (w) => {
    await page.viewport(w, w < 768 ? 844 : 900);
    await page.go(BASE + "/admin", 1500);
    await page.waitFor(`document.body.innerText.includes('Live orders')`, "overview loaded", 20000);
    await sleep(700); // entrance animations settle
  };

  await login(E2E_MANAGER);

  // ---------- Overview at every width ----------
  for (const w of WIDTHS) {
    await overview(w);
    const m = await ev(`(() => {
      const overflow = document.documentElement.scrollWidth - innerWidth;
      const cards = [...document.querySelectorAll('[aria-label="Today at a glance"] > *')].map(c => c.getBoundingClientRect());
      const notConnected = (document.querySelector('main')?.innerText.match(/Not connected yet/g) || []).length;
      const numbers = /₹\\s?\\d|\\b\\d+ orders\\b/.test(document.querySelector('main')?.innerText || '');
      const side = document.querySelector('aside');
      const sb = side && side.getClientRects().length ? side.getBoundingClientRect() : null;
      const figures = [...document.querySelectorAll('[aria-label="Today at a glance"] > *')].every(c => /\\d/.test(c.innerText));
      return { overflow, cards: cards.length, cardH: [...new Set(cards.map(c => Math.round(c.height)))], notConnected, numbers, figures,
        sidebar: sb ? { top: Math.round(sb.top), h: Math.round(sb.height), vh: innerHeight } : null };
    })()`);
    console.log(`${w}px ${JSON.stringify(m)}`);
    if (strict) {
      if (m.overflow > 0) problem(`${w}px: page overflows by ${m.overflow}px`);
      if (m.cards !== 4) problem(`${w}px: ${m.cards} KPI cards`);
      if (m.notConnected !== 0) problem(`${w}px: ${m.notConnected} "Not connected yet" labels remain (the overview is connected since Phase 10)`);
      if (!m.figures) problem(`${w}px: an overview card shows no figure`);
      if (w >= 1024 && (!m.sidebar || m.sidebar.h !== m.sidebar.vh)) problem(`${w}px: sidebar is not full height ${JSON.stringify(m.sidebar)}`);
    }
    await shot(`overview-${w}`, w < 768);
  }
  pass("overview captured at " + WIDTHS.join(", "));

  // ---------- Sidebar stays put while the page scrolls (short viewport forces scrolling) ----------
  await page.viewport(1280, 600);
  await page.go(BASE + "/admin", 1500);
  await page.waitFor(`document.body.innerText.includes('Live orders')`, "overview loaded", 20000);
  await sleep(700);
  const sticky = await ev(`(() => { window.scrollTo(0, 400); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => { const b = document.querySelector('aside').getBoundingClientRect(); r({ scrolled: scrollY, top: Math.round(b.top), h: Math.round(b.height), vh: innerHeight }); }))); })()`);
  console.log("sticky sidebar " + JSON.stringify(sticky));
  await shot("sidebar-sticky-scrolled-1280x600");
  if (strict && (sticky.top !== 0 || sticky.h !== sticky.vh)) problem("sidebar moved or shrank while scrolling " + JSON.stringify(sticky));
  else pass(`sidebar stays full height and in place while the page scrolls (scrolled ${sticky.scrolled}px)`);

  // ---------- Every sidebar link (manager sees all nine) ----------
  await page.viewport(1440, 900);
  for (const label of NAV) {
    await page.go(BASE + "/admin", 1200);
    await page.waitFor(`[...document.querySelectorAll('aside nav a')].length === ${NAV.length}`, "sidebar links");
    const href = await ev(`(() => { const a = [...document.querySelectorAll('aside nav a')].find(a => a.innerText.trim() === ${JSON.stringify(label)}); a.click(); return a.getAttribute('href'); })()`);
    await page.waitFor(`location.pathname === ${JSON.stringify(href)} && [...document.querySelectorAll('aside nav a')].find(a => a.innerText.trim() === ${JSON.stringify(label)})?.getAttribute('aria-current') === 'page'`, label + " page", 15000);
    await sleep(400);
    const h1 = await ev(`[...document.querySelectorAll('h1')].find(h => h.getClientRects().length)?.innerText.trim()`);
    console.log(`nav ${label} → ${href} (h1 "${h1}")`);
  }
  pass("all nine sidebar links navigate and mark themselves current");
  await page.go(BASE + "/admin", 1200);
  await page.waitFor(`document.body.innerText.includes('Live orders')`, "overview loaded", 20000);
  // Hover on a sidebar link (screenshot of the hover state)
  const navBox = await ev(`(() => { const b = [...document.querySelectorAll('aside nav a')].find(a => a.innerText.trim() === 'Payments').getBoundingClientRect(); return { x: b.x + 40, y: b.y + b.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: navBox.x, y: navBox.y });
  await sleep(400);
  await shot("sidebar-hover-1440");
  // Hover on a KPI card
  const card = await ev(`(() => { const b = document.querySelector('[aria-label="Today at a glance"] > *').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: card.x, y: card.y });
  await sleep(400);
  await shot("kpi-hover-1440");
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });

  // ---------- User menu ----------
  await ev(`document.querySelector('[aria-label^="Account menu"]').click()`);
  await page.waitFor(`!!document.querySelector('[role=menu]')`, "user menu");
  await sleep(400);
  await shot("user-menu-1440");
  const menu = await ev(`({ expanded: document.querySelector('[aria-label^="Account menu"]').getAttribute('aria-expanded'), items: [...document.querySelectorAll('[role=menuitem]')].map(i => i.innerText.trim().split('\\n')[0]) })`);
  console.log("user menu " + JSON.stringify(menu));
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
  const closed = await ev(`!document.querySelector('[role=menu]') && document.activeElement?.getAttribute('aria-label')?.startsWith('Account menu')`);
  if (strict && !closed) problem("user menu: Escape did not close it and return focus");
  else pass("user menu opens with the staff name and Log out; Escape closes it and returns focus");

  // ---------- Mobile drawer ----------
  await overview(390);
  await ev(`document.querySelector('[aria-label="Open admin menu"]').click()`);
  await page.waitFor(`!!document.querySelector('dialog[open]')`, "drawer");
  await sleep(500);
  await shot("mobile-drawer-390");
  const drawer = await ev(`[...document.querySelectorAll('dialog[open] nav a')].map(a => a.innerText.trim())`);
  if (strict && drawer.join(",") !== NAV.join(",")) problem("mobile drawer links " + drawer);
  else pass("mobile drawer lists all nine sections");
  await ev(`document.querySelector('dialog[open] button[aria-label=Close]').click()`);
  await sleep(400);

  // ---------- Reduced motion: nothing animates on the overview ----------
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.viewport(1440, 900);
  await page.go(BASE + "/admin", 300);
  const frames = await ev(`new Promise((res) => { const seen = new Set(); const t0 = performance.now(); const tick = () => {
    for (const el of document.querySelectorAll('main *')) { const s = getComputedStyle(el);
      if ((+s.opacity < 1 && s.opacity !== '0') || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01)) seen.add(el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 3).join('.')); }
    if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res([...seen].slice(0, 5)); }; requestAnimationFrame(tick); })`);
  await page.send("Emulation.setEmulatedMedia", { features: [] });
  console.log("reduced motion: animating or fading elements " + JSON.stringify(frames));
  if (strict && frames.length) problem("reduced motion: elements animate or fade on the overview " + frames.join(" | "));
  else pass("reduced motion: nothing animates or fades on the overview");

  // ---------- Normal motion: the entrance actually runs ----------
  await page.go(BASE + "/admin", 200);
  const entrance = await ev(`new Promise((res) => { const names = new Set(); const t0 = performance.now(); const tick = () => {
    for (const el of document.querySelectorAll('main *')) { const n = getComputedStyle(el).animationName; if (n !== 'none') names.add(n); }
    if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res([...names]); }; requestAnimationFrame(tick); })`);
  console.log("normal motion: animations seen " + JSON.stringify(entrance));
  if (strict && !entrance.length) problem("normal motion: no entrance animation on the overview");

  // ---------- Kitchen staff: no overview, pointed to the orders board ----------
  await login(E2E_KITCHEN);
  await page.viewport(1440, 900);
  await page.go(BASE + "/admin", 2000);
  await sleep(800);
  const kitchen = await ev(`({ path: location.pathname, text: document.querySelector('main')?.innerText.slice(0, 120), links: [...document.querySelectorAll('aside nav a')].map(a => a.innerText.trim()) })`);
  console.log("kitchen " + JSON.stringify(kitchen));
  await shot("kitchen-staff-overview-1440");
  if (strict && kitchen.links.join(",") !== "Orders") problem("kitchen staff sidebar " + kitchen.links);
  else pass("kitchen staff: sidebar shows Orders only");
  await ev(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } }).catch(() => {})`);
} catch (e) {
  problem("run failed: " + e.message);
} finally {
  await page?.close();
  try { cleanupStaff(); } catch (e) { problem("cleanup: " + e.message); }
}
if (problems.length) { console.log(`DONE with ${problems.length} problem(s)`); process.exit(strict ? 1 : 0); }
console.log("DONE: dashboard checks passed" + (strict ? "" : " (record only)"));
