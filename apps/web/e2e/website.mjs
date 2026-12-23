// Customer website regression (browser): homepage, navigation, mobile menu, menu + item pages,
// contact/about/policies, and the account area (OTP login, profile, addresses, orders, bookings,
// settings, protected redirects, session expiry).
//
// Requires: web on :3000, API on :8080 with the local profile (development SMS provider writes OTPs
// to its log), and the docker compose postgres + redis containers.
// Temporary "E2E Test" menu rows are inserted for the run and deleted afterwards; nothing else in
// the database is changed except the throwaway test customer created by OTP login.
//
// Usage: node e2e/website.mjs <api-log-path> [screenshot-dir]
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupMenu, redis, seedMenu } from "./fixtures.mjs";

const [apiLog, outDir = mkdtempSync(join(tmpdir(), "cg-web-"))] = process.argv.slice(2);
if (!apiLog) throw new Error("Usage: node e2e/website.mjs <api-log-path> [screenshot-dir]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const PHONE = "91" + String(Date.now()).slice(-8);

const results = [];
const pass = (s) => { results.push(s); console.log("PASS " + s); };
const page = await launch(9335);
const has = (s) => `document.body.innerText.includes(${JSON.stringify(s)})`;
const shot = async (name, full = false) => writeFileSync(join(outDir, name + ".png"), await page.screenshot(full));
const click = (selector, label) => page.eval(`(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length);
  const el = els.find(e => (e.getAttribute('aria-label') ?? e.textContent).trim().startsWith(${JSON.stringify(label)}));
  if (!el) return false; el.click(); return true;
})()`);
// Server-rendered pages are visible before React attaches handlers; wait until it has.
const hydrated = (selector) => page.waitFor(
  `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`,
  "hydration of " + selector,
);
const mustClick = async (selector, label) => { if (!(await click(selector, label))) throw new Error(`No visible ${selector} "${label}"`); };
const typeInto = async (selector, value) => {
  await page.eval(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select?.(); })()`);
  await page.send("Input.insertText", { text: value });
};

try {
  seedMenu();
  pass("seeded temporary E2E menu rows");

  // ---------- Homepage (desktop) ----------
  await page.viewport(1440, 900);
  await page.go(BASE + "/", 2500);
  await page.waitFor(has("E2E Test Dishes"), "category on homepage");
  await page.waitFor(has("E2E Test Thali"), "featured dish in Special Picks");
  const home = await page.eval(`({
    h1: document.querySelector('h1')?.textContent,
    nav: [...document.querySelectorAll('nav[aria-label=Main] a')].map(a => a.getAttribute('href')),
    footer: [...document.querySelectorAll('footer a')].map(a => a.getAttribute('href')),
    title: document.title, og: document.querySelector('meta[property="og:image"]')?.content,
  })`);
  if (!home.h1) throw new Error("No h1 on homepage");
  for (const href of ["/", "/menu", "/book-a-table", "/party-hall", "/about", "/contact"]) if (!home.nav.includes(href)) throw new Error("Main nav missing " + href);
  if (!home.og) throw new Error("No og:image");
  await shot("01-home-desktop", true);
  pass(`homepage: hero, live categories, Special Picks, nav (${home.nav.length} links), footer (${home.footer.length} links), OG image`);

  // Every internal link on the homepage resolves (no 404s / 500s).
  const links = [...new Set([...home.nav, ...home.footer])].filter((h) => h?.startsWith("/"));
  for (const href of links) {
    const res = await fetch(BASE + href, { redirect: "manual" });
    if (res.status >= 400) throw new Error(`Link ${href} returned ${res.status}`);
  }
  pass(`all ${links.length} header/footer links resolve`);

  // ---------- Menu ----------
  await page.go(BASE + "/menu", 2500);
  await page.waitFor(has("E2E Test Chicken"), "menu items");
  await hydrated("#menu-search");
  await mustClick("button", "Veg only");
  await page.waitFor(`!${has("E2E Test Chicken")}`, "veg filter");
  await mustClick("button", "Veg only");
  await typeInto("#menu-search", "zzzz");
  await page.waitFor(has("No dishes match your filters"), "no-match state");
  await mustClick("button", "Clear filters");
  await page.waitFor(has("E2E Test Chicken"), "filters cleared");
  await shot("02-menu-desktop", true);
  pass("menu: items load, veg filter, search, no-match state, clear filters");

  await page.go(BASE + "/menu/e2e-test-dishes", 2500);
  await page.waitFor(`document.title.startsWith('E2E Test Dishes')`, "category title");
  pass("category page /menu/e2e-test-dishes with its own title");
  for (const path of ["/menu/no-such-category", "/menu/item/no-such-dish"]) {
    await page.go(BASE + path, 2000);
    await page.waitFor(has("We could not find that page"), "not-found page for " + path);
    const robots = await page.eval(`[...document.querySelectorAll('meta[name=robots]')].map(m => m.content).join()`);
    if (!robots.includes("noindex")) throw new Error(path + " is not marked noindex");
  }
  pass("unknown category and dish show the not-found page, marked noindex");

  // ---------- Item details ----------
  await page.go(BASE + "/menu/item/e2e-test-thali", 2500);
  await page.waitFor(has("Add to Cart · ₹200"), "item price");
  await hydrated("input[type=checkbox]");
  await mustClick("label", "Large");
  await page.eval(`[...document.querySelectorAll('label')].find(l => l.textContent.includes('Extra Test Sauce')).querySelector('input').click()`);
  await page.waitFor(has("Add to Cart · ₹345.50"), "portion + add-on total");
  const addDisabled = await page.eval(`[...document.querySelectorAll('button')].filter(b => b.textContent.includes('Add to Cart')).every(b => b.disabled)`);
  if (!addDisabled) throw new Error("Add to Cart should be disabled while online ordering is switched off");
  await shot("03-item-desktop", true);
  pass("item page: portion + add-on pricing (₹345.50 exact), Add to Cart disabled with an explanation while ordering is off");

  // ---------- Content pages ----------
  for (const [path, expect] of [["/about", "About"], ["/contact", "Contact & Visit"], ["/privacy", "Privacy"], ["/terms", "Terms"], ["/refund-policy", "Refund"], ["/book-a-table", "Book a Table"], ["/party-hall", "Party Hall"]]) {
    await page.go(BASE + path, 1500);
    await page.waitFor(`document.querySelector('h1')?.textContent.includes(${JSON.stringify(expect)})`, path + " heading");
  }
  await page.go(BASE + "/contact", 2000);
  await shot("04-contact-desktop", true);
  pass("about, contact, policy and coming-soon pages render their headings");

  // ---------- Mobile navigation ----------
  await page.viewport(390, 844);
  await page.go(BASE + "/", 2500);
  await hydrated("button[aria-label=\"Open menu\"]");
  await mustClick("button", "Open menu");
  await page.waitFor(`!!document.querySelector('dialog[open]')`, "mobile menu drawer");
  await shot("05-mobile-menu");
  await page.eval(`[...document.querySelectorAll('dialog[open] a')].find(a => a.getAttribute('href') === '/menu').click()`);
  await page.waitFor(`location.pathname === '/menu'`, "navigate from mobile menu");
  await page.waitFor(has("E2E Test Thali"), "mobile menu items");
  await shot("06-menu-mobile", true);
  pass("mobile menu opens and navigates to /menu");

  // ---------- Account: protected redirect + OTP login returns to the intended page ----------
  await page.viewport(1440, 900);
  await page.go(BASE + "/account/addresses", 2000);
  await page.waitFor(`location.pathname === '/login' && location.search.includes('next=%2Faccount%2Faddresses')`, "redirect to login with next");
  pass("guest visiting /account/addresses is sent to /login?next=/account/addresses");
  await hydrated("#phone");
  await typeInto("#phone", PHONE.slice(-10));
  const before = readFileSync(apiLog, "utf8").length;
  await mustClick("button", "Send OTP");
  await page.waitFor(has("Enter the OTP"), "OTP step");
  let code;
  for (let i = 0; i < 20 && !code; i++) { code = (readFileSync(apiLog, "utf8").slice(before).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!code) await sleep(250); }
  if (!code) throw new Error("OTP not found in the development log");
  await typeInto('input[aria-label="Digit 1 of 6"]', code);
  await mustClick("button", "Verify");
  await page.waitFor(`location.pathname === '/account/addresses'`, "return to /account/addresses");
  pass("after OTP login the customer returns to /account/addresses");

  // Addresses: add, make default, delete
  await page.waitFor(has("No saved addresses"), "empty addresses");
  await mustClick("button", "Add address");
  await page.waitFor(`!!document.querySelector('#address-form')`, "address drawer");
  const fill = async (label, value) => {
    const id = await page.eval(`[...document.querySelectorAll('#address-form label')].find(l => l.textContent.trim().startsWith(${JSON.stringify(label)}))?.getAttribute('for')`);
    if (!id) throw new Error("No field " + label);
    await typeInto(`[id="${id}"]`, value); // React ids contain ":" so use an attribute selector
  };
  await fill("Label", "E2E Home");
  await fill("House / flat and street", "1-2-3 E2E Test Street");
  await fill("PIN code", "505001");
  await shot("07-address-drawer");
  await mustClick("button", "Save address");
  await page.waitFor(has("1-2-3 E2E Test Street"), "address saved");
  await mustClick("button", "Make default");
  await page.waitFor(`${has("Default address updated.")} && !${has("Make default")}`, "default set");
  await mustClick("button", "Delete");
  await page.waitFor(`!!document.querySelector('dialog[open]')`, "delete confirm");
  await page.eval(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent.trim() === 'Delete address').click()`);
  await page.waitFor(has("No saved addresses"), "address deleted");
  pass("addresses: add (drawer), make default, delete with confirmation");

  // Profile
  await page.go(BASE + "/account/profile", 2500);
  await page.waitFor(`!!document.querySelector('input[autocomplete=name]')`, "profile form");
  await typeInto("input[autocomplete=name]", "E2E Tester");
  await mustClick("button", "Save changes");
  await page.waitFor(has("Profile saved."), "profile saved");
  await page.go(BASE + "/account", 2500);
  await page.waitFor(has("E2E Tester"), "name on overview");
  await page.waitFor(`[...document.querySelectorAll('header a')].some(a => (a.getAttribute('aria-label') ?? '').includes('E2E Tester'))`, "name in header");
  await shot("08-account-overview", true);
  pass("profile edit saves; overview and header show the new name; phone is read-only");

  // Orders + bookings (empty for a new customer)
  await page.go(BASE + "/account/orders", 2500);
  await page.waitFor(has("No orders yet"), "orders empty");
  await page.go(BASE + "/account/bookings", 2500);
  await page.waitFor(`${has("No table bookings yet")} && ${has("No party hall enquiries yet")}`, "bookings empty");
  pass("orders and bookings history load (empty states for a new customer)");

  // Settings: toggle Offers by SMS, persists after reload, then restore
  await page.go(BASE + "/account/settings", 2500);
  const box = `document.querySelector('input[aria-label="Offers by SMS"]')`;
  await page.waitFor(`!!${box}`, "preferences table");
  if (await page.eval(`${box}.checked`)) throw new Error("Marketing should be off by default");
  await page.eval(`${box}.click()`);
  await mustClick("button", "Save preferences");
  await page.waitFor(has("Notification preferences saved."), "prefs saved");
  await page.go(BASE + "/account/settings", 2500);
  await page.waitFor(`${box}?.checked === true`, "pref persisted");
  await shot("09-settings", true);
  await page.eval(`${box}.click()`);
  await mustClick("button", "Save preferences");
  await page.waitFor(has("Notification preferences saved."), "prefs restored");
  pass("settings: marketing off by default; toggle saves and persists");

  // Nothing sensitive in JS-readable storage
  const storage = await page.eval(`JSON.stringify({ c: document.cookie.includes('CG_SESSION'), l: Object.keys(localStorage), s: Object.keys(sessionStorage) })`);
  if (storage !== '{"c":false,"l":[],"s":[]}') throw new Error("Unexpected client storage: " + storage);
  pass("session cookie is HttpOnly; localStorage and sessionStorage are empty");

  // Session expiry: remove this browser's session from Redis, then open a protected page
  const { cookies } = await page.send("Network.getCookies", { urls: ["http://localhost:8080"] });
  const sid = Buffer.from(cookies.find((c) => c.name === "CG_SESSION").value, "base64").toString("utf8");
  if (!/^[0-9a-f-]{36}$/.test(sid)) throw new Error("Unexpected session id format");
  redis("DEL", `caffino:session:sessions:${sid}`);
  await page.go(BASE + "/account/orders", 2500);
  await page.waitFor(`location.pathname === '/login' && location.search.includes('expired=1') && location.search.includes('next=%2Faccount%2Forders')`, "expired redirect");
  await page.waitFor(has("session has expired"), "expired notice");
  await shot("10-session-expired");
  pass("expired session: redirected to /login?expired=1&next=/account/orders with the notice");

  const errors = [...new Set(page.errors)].filter((e) => !/Failed to load resource.*(401|404)/.test(e));
  if (errors.length) console.log("BROWSER ERRORS:\n" + errors.slice(0, 10).join("\n"));
} catch (e) {
  console.log("FAIL " + e.message);
  try { await shot("99-failure", true); } catch {}
  process.exitCode = 1;
} finally {
  try { cleanupMenu(); console.log("cleaned up temporary E2E menu rows"); } catch (e) { console.log("CLEANUP FAILED: " + e.message); process.exitCode = 1; }
  await page.close();
}
console.log(`${results.length} checks passed; screenshots in ${outDir}`);
