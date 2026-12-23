// Admin menu → customer site, in a real browser on the DEMO database: reorder a dish, change its price, flag it
// Bestseller, switch it off; each change is read back from the public menu and then undone.
//   E2E_DB=caffino_grand_demo node e2e/official-menu-admin.mjs [screenshot-dir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { E2E_OWNER, E2E_STAFF_PASSWORD, psql, resetLoginRateLimits, seedOwner } from "./fixtures.mjs";

if (!process.env.E2E_DB?.endsWith("_demo")) { console.error("Set E2E_DB to the demo database (caffino_grand_demo)."); process.exit(1); }
const BASE = "http://localhost:3000", API = "http://localhost:8080/api/v1/public/menu";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/official-menu"; mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"} ${n} ${ok ? "" : d}`); };
const soups = async () => (await (await fetch(`${API}/items?category=soups`, { cache: "no-store" })).json()).data;
const until = async (fn) => { for (let i = 0; i < 40; i++) { if (await fn()) return true; await sleep(250); } return false; };

const before = await soups();
seedOwner(); resetLoginRateLimits();
const page = await launch(9441); const ev = (e) => page.eval(e);
const vis = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length)`;
const press = async (sel, label) => { await page.waitFor(`${vis(sel)}.some((b) => !b.disabled && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(label)}) && Object.keys(b).some((k) => k.startsWith('__reactProps')))`, `button ${label}`, 30000); await ev(`${vis(sel)}.find((b) => !b.disabled && (b.getAttribute('aria-label') ?? b.textContent).trim().startsWith(${JSON.stringify(label)})).click()`); };
const type = async (sel, v) => { await ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.select(); })()`); await page.send("Input.insertText", { text: v }); };
try {
  await page.viewport(1440, 1000);
  await page.go(BASE + "/admin/login", 2500);
  await page.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps')); })()`, "login form", 60000);
  await type("#email", E2E_OWNER); await type("#password", E2E_STAFF_PASSWORD); await press("button", "Sign in");
  await page.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "signed in", 30000);
  await page.go(BASE + "/admin/menu", 2500);
  await page.waitFor(`document.body.innerText.includes('228 items · 29 categories')`, "menu figures", 30000);
  check("admin shows 228 items and 29 categories", true);
  await press("button", "Soups");
  await press("button", `Move ${before[0].name} down`);
  check("moving a dish down changes the customer menu", await until(async () => (await soups())[1].name === before[0].name));
  await sleep(800); writeFileSync(join(OUT, "admin-menu-1440.png"), await page.screenshot(false));
  await press("button", `Move ${before[0].name} up`);
  check("moving it up restores the order", await until(async () => JSON.stringify((await soups()).map((i) => i.name)) === JSON.stringify(before.map((i) => i.name))));

  const row = before[0];
  const edit = async (price, toggle) => {
    await sleep(600);
    await ev(`${vis("tr")}.find((r) => r.innerText.includes(${JSON.stringify(row.name)})).querySelectorAll('button').forEach((b) => { if (b.textContent.trim() === 'Edit') b.click(); })`);
    await page.waitFor(`document.querySelector('dialog[open]')?.innerText.includes('Edit menu item') && [...document.querySelectorAll('dialog[open] input')].some((i) => i.value === ${JSON.stringify(row.name)})`, "drawer", 20000);
    await sleep(1500); // the dish has been fetched again (the drawer first shows its last content for a moment)
    await ev(`(() => { const l = [...document.querySelectorAll('dialog[open] label')].find((x) => x.textContent.trim().startsWith('Price (₹)')); const i = document.getElementById(l.htmlFor); i.focus(); i.select(); })()`);
    await page.send("Input.insertText", { text: price });
    if (toggle) await ev(`[...document.querySelectorAll('dialog[open] [role=switch]')].find((s) => (s.getAttribute('aria-label') ?? s.closest('label,div')?.textContent ?? '').includes('Bestseller')).click()`);
    await press("dialog[open] button", "Save item");
  };
  await edit("131.50", true);
  check("a new price and the Bestseller flag reach the customer menu", await until(async () => { const i = (await soups())[0]; return i.price === "131.50" && i.bestseller; }), JSON.stringify((await soups())[0]));
  await edit(row.price, true);
  check("the old values are back", await until(async () => { const i = (await soups())[0]; return i.price === row.price && !i.bestseller; }));
  const flip = () => ev(`${vis("[role=switch]")}.find((s) => (document.getElementById(s.getAttribute('aria-labelledby'))?.textContent ?? '').startsWith(${JSON.stringify(row.name)})).click()`);
  await sleep(800); await flip();
  check("switching a dish off reaches the customer menu", await until(async () => !(await soups()).find((i) => i.name === row.name).available));
  await sleep(800); await flip();
  check("and on again", await until(async () => (await soups()).find((i) => i.name === row.name).available));

  await page.go(BASE + "/", 4000);
  await page.waitFor(`!!document.querySelector('#explore-menu') && !!document.querySelector('#col-combos')`, "homepage sections", 30000);
  console.log("homepage sections: " + await ev(`[...document.querySelectorAll('main h2')].map((h) => h.innerText).join(' | ')`));
  await page.go(BASE + "/menu/item/water-bottle", 3000);
  check("an MRP item shows MRP and cannot be added", await ev(`document.querySelector('main').innerText.includes('MRP') && !/₹0/.test(document.querySelector('main').innerText) && ${vis("main button")}.some((b) => b.disabled && b.innerText.includes('Not available online'))`));
} finally {
  await page.close();
  psql(`UPDATE menu_items SET available = true, base_price = ${before[0].price}, bestseller = false WHERE slug = '${before[0].slug}'; DELETE FROM staff WHERE user_id IN (SELECT id FROM users WHERE email = '${E2E_OWNER}'); DELETE FROM users WHERE email = '${E2E_OWNER}';`);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
