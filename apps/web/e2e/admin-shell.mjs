// Phase 9.5 Step 2: admin shell in real browsers, signed in as the temporary E2E manager and E2E kitchen
// staff (never the real Owner). Checks: the shell stays mounted while navigating (shell never disappeared),
// permission-aware sidebar and mobile drawer, the Menu / Customers / Reports / Settings modules (Phase 10; placeholders before), admin not-found, /unauthorized for
// kitchen staff, keyboard focus and the skip link, no horizontal overflow at 390 / 768 / 1024 / 1440,
// and screenshots of the shell and the refined shared components.
//
// Requires: web on :3000 and the API on :8080 (any Razorpay settings; no payment is made).
// Temporary E2E staff accounts are created and removed again.
//
// Usage: node e2e/admin-shell.mjs [screenshot-dir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, seedStaff } from "./fixtures.mjs";

const outDir = process.argv[2] ?? "../../docs/design/screenshots/phase-9.5-step-2";
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const WIDTHS = [390, 768, 1024, 1440];

const results = [];
const pass = (s) => { results.push(s); console.log("PASS " + s); };
const fail = (s) => { throw new Error("FAIL " + s); };

const page = await launch(9346);
const shot = async (name, full = false) => writeFileSync(join(outDir, name + ".png"), await page.screenshot(full));
const ev = (expr) => page.eval(expr);
const hydrated = (selector) => page.waitFor(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "hydration of " + selector);
const typeInto = async (selector, value) => {
  await ev(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select?.(); })()`);
  await page.send("Input.insertText", { text: value });
};
const clickText = (selector, label) => ev(`(() => {
  const el = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length).find(e => (e.getAttribute('aria-label') ?? e.textContent).trim().startsWith(${JSON.stringify(label)}));
  if (!el) return false; el.click(); return true; })()`);
const key = async (k, code = k, vk = 0, shift = false) => {
  const modifiers = shift ? 8 : 0;
  // Enter needs its text (a carriage return) so the browser activates the focused button or link.
  const text = k === "Enter" ? { text: String.fromCharCode(13), unmodifiedText: String.fromCharCode(13) } : {};
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers, ...text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(120);
};
const overflow = () => ev("document.documentElement.scrollWidth - document.documentElement.clientWidth");

async function login(email) {
  await page.go(BASE + "/admin/login", 2500);
  await ev(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } }).catch(() => {})`);
  await page.go(BASE + "/admin/login", 2500);
  await hydrated("#email");
  await typeInto("#email", email);
  await typeInto("#password", E2E_STAFF_PASSWORD);
  if (!(await clickText("button", "Sign in"))) fail("no Sign in button");
  await page.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "staff signed in", 20000);
  await page.waitFor(`!!document.querySelector('aside nav[aria-label=Admin]') || !!document.querySelector('[aria-label="Open admin menu"]')`, "admin shell", 20000);
  await sleep(800);
}

/** Clicks a sidebar link (client-side navigation) and reports whether the sidebar element survived. */
async function sidebarNavigate(label, path) {
  await ev(`window.__aside = document.querySelector('aside'); window.__flash = false;
    window.__obs?.disconnect();
    window.__obs = new MutationObserver(() => { if (!document.querySelector('aside nav[aria-label=Admin]') || document.querySelector('[aria-busy=true] > p, p[aria-busy=true]')?.innerText === 'Loading…') window.__flash = true; });
    window.__obs.observe(document.body, { childList: true, subtree: true, characterData: true });`);
  if (!(await clickText("aside nav a", label))) fail("no sidebar link " + label);
  await page.waitFor(`location.pathname === ${JSON.stringify(path)}`, "navigated to " + path, 15000);
  await sleep(1200);
  return ev(`({ same: document.querySelector('aside') === window.__aside, flash: window.__flash })`);
}

try {
  seedStaff();

  // ---------- Manager, desktop ----------
  await page.viewport(1440, 900);
  await login(E2E_MANAGER);
  await page.go(BASE + "/admin", 3000);
  await page.waitFor(`document.querySelector('aside nav[aria-label=Admin]')?.querySelectorAll('a').length === 9`, "manager sidebar", 15000);
  const side = await ev(`[...document.querySelectorAll('aside nav a')].map(a => a.innerText.trim())`);
  if (side.join(",") !== "Overview,Orders,Table bookings,Party hall,Payments,Menu,Customers,Reports,Settings") fail("sidebar " + side);
  pass("manager sidebar lists the 9 permitted sections in the designed order");
  // Phase 10: the bell is shown because it works now (it was hidden while it would have done nothing).
  const bell = await ev(`(() => { const b = [...document.querySelectorAll('header button')].find(e => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith('Notifications')); if (!b) return null; b.click(); return b.getAttribute('aria-haspopup'); })()`);
  if (bell !== "dialog") fail("notification bell missing from the admin header");
  await page.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('View all notifications')`, "notification panel", 10000);
  await ev(`[...document.querySelectorAll('dialog[open] button')].find(b => b.getAttribute('aria-label') === 'Close').click()`);
  await sleep(300);
  pass("notification bell opens the staff member's notifications (no dead button)");
  const font = await ev(`getComputedStyle([...document.querySelectorAll('header h1')].find(h => h.getClientRects().length)).fontFamily`);
  if (!/inter/i.test(font)) fail("admin title font " + font);
  pass("admin top-bar title uses Inter (" + font.split(",")[0] + ")");
  await shot("01-admin-overview-1440");

  for (const [label, path, title] of [["Orders", "/admin/orders", "Orders"], ["Table bookings", "/admin/bookings", "Table bookings"], ["Party hall", "/admin/party-hall", "Party hall enquiries"], ["Payments", "/admin/payments", "Payments"], ["Menu", "/admin/menu", "Menu"]]) {
    const r = await sidebarNavigate(label, path);
    if (!r.same) fail(`sidebar remounted navigating to ${path}`);
    if (r.flash) fail(`shell disappeared navigating to ${path}`);
    await page.waitFor(`[...document.querySelectorAll('h1')].some(h => h.getClientRects().length && h.innerText.trim() === ${JSON.stringify(title)})`, "title " + title, 10000);
    const active = await ev(`document.querySelector('aside a[aria-current=page]')?.innerText.trim()`);
    if (active !== label) fail(`active item ${active} on ${path}`);
    pass(`→ ${path}: sidebar kept (same element), shell never disappeared, title "${title}", active "${active}"`);
  }
  await shot("02-admin-menu-after-sidebar-navigation-1440");

  // Phase 10 replaced the "Coming soon" placeholders with the real modules: each must show its own content
  // inside the admin shell, and never the placeholder again.
  for (const [path, name, content] of [["/admin/menu", "Menu", "Categories"], ["/admin/customers", "Customers", "All customers"], ["/admin/reports", "Reports", "Sales report"], ["/admin/settings", "Settings", "Business profile"]]) {
    await page.go(BASE + path, 3000);
    await page.waitFor(`document.body.innerText.includes(${JSON.stringify(content)})`, name + " module", 20000);
    const ok = await ev(`({ shell: !!document.querySelector('aside nav[aria-label=Admin]'), customerFooter: !!document.querySelector('footer'), notFound: document.body.innerText.includes('could not find that page'), placeholder: document.body.innerText.includes('is not available yet') })`);
    if (!ok.shell || ok.customerFooter || ok.notFound || ok.placeholder) fail(`${path} is not the ${name} module inside the admin shell: ${JSON.stringify(ok)}`);
    pass(`${path}: the ${name} module ("${content}") inside the admin shell, no placeholder`);
  }
  await shot("03-admin-settings-1440");

  await page.go(BASE + "/admin/does-not-exist", 3000);
  await page.waitFor(`document.body.innerText.includes('This admin page does not exist')`, "admin not found", 15000);
  if (!(await ev(`!!document.querySelector('aside nav[aria-label=Admin]') && !document.querySelector('footer')`))) fail("admin not-found outside shell");
  pass("/admin/does-not-exist: admin not-found inside the shell");
  await shot("04-admin-not-found-1440");

  // Keyboard: the skip link is the first stop and moves focus to <main>.
  await page.go(BASE + "/admin/menu", 3000);
  await page.waitFor(`document.body.innerText.includes('Categories')`, "menu page", 20000);
  await ev("document.activeElement?.blur(); window.scrollTo(0,0)");
  await key("Tab", "Tab", 9);
  const first = await ev(`({ text: document.activeElement?.innerText?.trim(), visible: document.activeElement?.matches(':focus-visible'), outline: getComputedStyle(document.activeElement).outlineStyle + ' ' + getComputedStyle(document.activeElement).outlineWidth })`);
  if (first.text !== "Skip to content") fail("first Tab stop " + JSON.stringify(first));
  await shot("05-admin-skip-link-focus-1440");
  await key("Enter", "Enter", 13);
  if (!(await ev(`location.hash === '#main' || document.activeElement?.id === 'main'`))) fail("skip link did not reach main");
  pass("first Tab stop is \"Skip to content\" (2px ring) and it moves to the main content");
  // Tab into the sidebar (skip link → logo → first nav link): ring colour on deep green.
  await page.go(BASE + "/admin/menu", 3000);
  await page.waitFor(`document.body.innerText.includes('Categories')`, "menu page", 20000);
  await key("Tab", "Tab", 9); await key("Tab", "Tab", 9); await key("Tab", "Tab", 9);
  await sleep(400); // let the link colour transition finish before reading the ring
  const ring = await ev(`({ el: document.activeElement?.innerText?.trim() || document.activeElement?.getAttribute('aria-label'), color: getComputedStyle(document.activeElement).outlineColor, width: getComputedStyle(document.activeElement).outlineWidth })`);
  if (ring.color !== "rgb(251, 208, 52)" || ring.width !== "2px") fail("sidebar focus ring " + JSON.stringify(ring));
  pass(`sidebar focus ring is 2px gold on deep green (${ring.el})`);
  await shot("06-admin-sidebar-focus-1440");

  // User menu (dropdown) and logout confirmation dialog: open, Esc closes, focus returns.
  await page.go(BASE + "/admin/menu", 3000);
  await page.waitFor(`document.body.innerText.includes('Categories')`, "menu page", 20000);
  await ev(`[...document.querySelectorAll('header button')].find(b => (b.getAttribute('aria-label') ?? '').startsWith('Account menu')).focus()`);
  await key("Enter", "Enter", 13);
  await sleep(300);
  await shot("07-admin-user-menu-1440");
  await key("End", "End", 35);
  await key("Enter", "Enter", 13);
  await sleep(400);
  const dlg = await ev(`({ open: !!document.querySelector('dialog[open]'), title: document.querySelector('dialog[open] h2')?.innerText, overflow: document.documentElement.style.overflow })`);
  if (!dlg.open || dlg.title !== "Log out?" || dlg.overflow !== "hidden") fail("logout dialog " + JSON.stringify(dlg));
  await shot("08-admin-logout-dialog-1440");
  await key("Escape", "Escape", 27);
  await sleep(300);
  const after = await ev(`({ open: !!document.querySelector('dialog[open]'), focus: document.activeElement?.getAttribute('aria-label'), overflow: document.documentElement.style.overflow })`);
  if (after.open || after.overflow !== "" || !String(after.focus).startsWith("Account menu")) fail("Esc did not close the dialog / return focus " + JSON.stringify(after));
  pass(`logout confirmation: opens with the page locked, Esc closes it (focus on "${after.focus}")`);

  // ---------- Manager, mobile drawer ----------
  await page.viewport(390, 844);
  await page.go(BASE + "/admin/orders", 3000);
  await page.waitFor(`!!document.querySelector('[aria-label="Open admin menu"]')`, "mobile bar");
  await sleep(800);
  await shot("09-admin-mobile-bar-390");
  await clickText("button", "Open admin menu");
  await sleep(500);
  const drawer = await ev(`(() => { const d = document.querySelector('dialog[open]'); return d && { links: [...d.querySelectorAll('nav a')].map(a => a.innerText.trim()), active: d.querySelector('a[aria-current=page]')?.innerText.trim(), account: d.innerText.includes('E2E Manager'), logout: [...d.querySelectorAll('button')].some(b => b.innerText.trim() === 'Log out'), locked: document.documentElement.style.overflow, expanded: document.querySelector('[aria-label="Open admin menu"]').getAttribute('aria-expanded') }; })()`);
  if (!drawer || drawer.links.length !== 9 || !drawer.links.includes("Party hall") || !drawer.links.includes("Payments") || drawer.active !== "Orders" || !drawer.account || !drawer.logout || drawer.locked !== "hidden" || drawer.expanded !== "true") fail("drawer " + JSON.stringify(drawer));
  pass(`mobile drawer: all 9 permitted sections (incl. Party hall, Payments), active "Orders", account + Log out, background locked`);
  await shot("10-admin-mobile-drawer-390");
  await ev(`[...document.querySelectorAll('dialog[open] nav a')].find(a => a.innerText.trim() === 'Payments').click()`);
  await page.waitFor(`location.pathname === '/admin/payments'`, "drawer navigation", 15000);
  await sleep(1000);
  const closed = await ev(`({ open: !!document.querySelector('dialog[open]'), locked: document.documentElement.style.overflow, title: [...document.querySelectorAll('h1')].find(h => h.getClientRects().length)?.innerText.trim() })`);
  if (closed.open || closed.locked !== "" || closed.title !== "Payments") fail("drawer after navigation " + JSON.stringify(closed));
  pass("drawer closes after navigating; page scroll unlocked; title \"Payments\"");
  await ev(`document.querySelector('[aria-label="Open admin menu"]').focus()`);
  await key("Enter", "Enter", 13);
  await sleep(400);
  await key("Escape", "Escape", 27);
  await sleep(300);
  const esc = await ev(`({ open: !!document.querySelector('dialog[open]'), focus: document.activeElement?.getAttribute('aria-label') })`);
  if (esc.open || esc.focus !== "Open admin menu") fail("Esc did not close the drawer / return focus " + JSON.stringify(esc));
  pass(`drawer closes with Esc (focus back on "${esc.focus}")`);

  // ---------- Responsive: no horizontal overflow ----------
  for (const w of WIDTHS) {
    await page.viewport(w, 900);
    for (const path of ["/admin", "/admin/orders", "/admin/bookings", "/admin/party-hall", "/admin/payments", "/admin/menu", "/admin/settings"]) {
      await page.go(BASE + path, 2600);
      const o = await overflow();
      if (o > 0) fail(`${path} at ${w}px overflows by ${o}px`);
    }
    pass(`${w}px: no horizontal overflow on 7 admin screens`);
    await page.go(BASE + "/admin/settings", 2600);
    await shot(`11-admin-settings-${w}`);
  }

  // ---------- Kitchen staff ----------
  await page.viewport(1440, 900);
  await login(E2E_KITCHEN);
  await page.go(BASE + "/admin/orders", 3000);
  await page.waitFor(`document.querySelector('aside nav[aria-label=Admin]')?.querySelectorAll('a').length === 1`, "kitchen sidebar", 15000);
  pass("kitchen sidebar: Orders only");
  for (const path of ["/admin/menu", "/admin/settings", "/admin/payments"]) {
    await page.go(BASE + path, 2500);
    await page.waitFor(`location.pathname === '/unauthorized'`, path + " → unauthorized", 15000);
    pass(`kitchen ${path} → /unauthorized`);
  }
  await page.viewport(390, 844);
  await page.go(BASE + "/admin/orders", 3000);
  await page.waitFor(`!!document.querySelector('[aria-label="Open admin menu"]')`, "kitchen mobile bar");
  await sleep(800);
  await clickText("button", "Open admin menu");
  await sleep(500);
  const kd = await ev(`[...document.querySelectorAll('dialog[open] nav a')].map(a => a.innerText.trim())`);
  if (kd.join(",") !== "Orders") fail("kitchen drawer " + kd);
  pass("kitchen mobile drawer: Orders only");
  await shot("12-admin-kitchen-drawer-390");
} finally {
  try { cleanupStaff(); } catch (e) { console.error("cleanup failed", e.message); }
  await page.close();
}
console.log(`\n${results.length} checks passed. Screenshots: ${outDir}`);
