// End-to-end check of the customer website on the official menu in the DEMO database (scripts/menu): photos, menu filters, search, sorting,
// dish customisation, the cart's server-priced total, layout from 320px to a large desktop, accessibility and
// reduced motion.
//
// Safety: it refuses to run unless the API is connected to a database whose name ends in "_demo" and to no other
// application database. The only write it lets through is the cart price quote (a calculation; it stores nothing
// for a signed-out visitor). It never signs in, never checks out and never reaches a payment.
//
// Usage: node e2e/premium-menu-check.mjs [screenshot-dir]
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const API = "http://localhost:8080";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/premium-menu";
mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

// ---------- guard: demo database only ----------
const dbs = execFileSync("docker", ["exec", "-i", "caffino-grand-postgres-1", "sh", "-c", `psql -U "$POSTGRES_USER" -d postgres -At`],
  { input: "SELECT datname FROM pg_stat_activity WHERE datname LIKE 'caffino%' AND application_name NOT LIKE 'psql%' GROUP BY datname;", encoding: "utf8" }).split(/\s+/).filter(Boolean);
if (!dbs.length || dbs.some((d) => !d.endsWith("_demo"))) {
  console.error(`Refusing to run: the API must be connected to the demo database only (found: ${dbs.join(", ") || "none"}). See scripts/menu/README.md.`);
  process.exit(1);
}

let passed = 0; const problems = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };
const get = async (p) => (await (await fetch(API + p)).json()).data;
const [categories, items, restaurant] = await Promise.all([get("/api/v1/public/menu/categories"), get("/api/v1/public/menu/items"), get("/api/v1/public/restaurant")]);
console.log(`demo database ${dbs.join(", ")}: ${categories.length} categories, ${items.length} dishes, ${items.filter((i) => i.imageUrl).length} with a photo; ordering ${restaurant.ordering.acceptingOrders ? "open" : "closed"}`);

// ---------- every photo address works ----------
{
  const urls = [...items, ...categories].map((x) => x.imageUrl).filter(Boolean);
  const bad = [];
  for (const u of urls) { const r = await fetch(u.startsWith("/") ? BASE + u : u, { method: "HEAD" }); if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/")) bad.push(`${u} → ${r.status}`); }
  if (bad.length) problem(`broken photo addresses: ${bad.slice(0, 5).join("; ")}`); else pass(`all ${urls.length} photo addresses (dishes and categories) return an image`);
  const opt = await fetch(`${BASE}/_next/image?url=${encodeURIComponent(urls[0])}&w=640&q=75`, { headers: { Accept: "image/avif,image/webp,*/*" } });
  const size = (await opt.arrayBuffer()).byteLength;
  if (!opt.ok || size > 150_000) problem(`optimised phone image: ${opt.status}, ${size} bytes`); else pass(`a phone gets a ${opt.headers.get("content-type")} of ${Math.round(size / 1024)} KB, not the full-size file`);
}

const page = await launch(9371);
await page.send("Fetch.enable", { patterns: [{ urlPattern: API + "/*" }] });
page.on("Fetch.requestPaused", ({ requestId, request }) => {
  const path = new URL(request.url).pathname;
  const allowed = request.method === "GET" || request.method === "OPTIONS" || (request.method === "POST" && path === "/api/v1/cart/quote");
  return allowed ? page.send("Fetch.continueRequest", { requestId }) : page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
});
const ev = (e) => page.eval(e);
const shot = async (name, full = false) => { await sleep(500); writeFileSync(join(OUT, name + ".png"), await page.screenshot(full)); };
const visible = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length)`;
const dishNames = () => ev(`[...new Set(${visible("main article")}.map((a) => (a.querySelector('h3 a') ?? a.querySelector('h3')).innerText.trim()))]`);
const chip = (name) => `${visible('[aria-label="Filters"] button')}.find((b) => b.innerText.trim() === ${JSON.stringify(name)})`;
const openMenu = async (path = "/menu") => {
  await page.go(BASE + path, 2500);
  await page.waitFor(`!!document.querySelector('#menu-search') && Object.keys(document.querySelector('#menu-search')).some((k) => k.startsWith('__reactProps'))`, "menu hydrated", 60000);
  await page.waitFor(`!document.body.innerText.includes('Pickup orders only. Delivery coming soon.')`, "settings loaded", 30000);
  await sleep(600);
};
async function scrollThrough() {
  const h = await ev("document.documentElement.scrollHeight"); const step = Math.round((await ev("innerHeight")) * 0.8);
  for (let y = 0; y < h; y += step) { await ev(`window.scrollTo(0, ${y})`); await sleep(120); }
  await sleep(1200);
}
// Some dish names are printed in two categories, so names are compared as sets.
const same = (a, b) => JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

try {
  // ---------- menu: content, filters, search, sorting ----------
  for (const w of [390, 1440]) {
    const before = problems.length;
    await page.viewport(w, w < 768 ? 844 : 900);
    await ev(`try { localStorage.removeItem('cg-cart') } catch {}`);
    await openMenu();
    if (!same(await dishNames(), items.map((i) => i.name))) problem(`${w}px /menu: the dishes shown differ from the ${items.length} published`);
    const sections = await ev(`${visible("main section h2")}.map((h) => h.childNodes[0].textContent.trim())`);
    if (!same(sections, categories.map((c) => c.name))) problem(`${w}px /menu: category sections ${JSON.stringify(sections)}`);
    const marked = { Bestsellers: (i) => i.bestseller, Featured: (i) => i.featured, New: (i) => i.newArrival };
    for (const [label, keep] of Object.entries(marked)) {
      // The chip exists exactly when the menu marks such dishes.
      if ((await ev(`!!${chip(label)}`)) !== items.some(keep)) problem(`${w}px: the "${label}" filter is shown without such dishes, or missing`);
    }
    for (const [label, keep] of [["Veg only", (i) => i.dietType === "VEG"], ["Non-veg", (i) => i.dietType !== "VEG"], ["Available now", (i) => i.available], ...Object.entries(marked).filter(([, keep]) => items.some(keep))]) {
      await ev(`${chip(label)}.click()`); await sleep(250);
      if (!same(await dishNames(), items.filter(keep).map((i) => i.name))) problem(`${w}px: filter "${label}" is wrong`);
      await ev(`${chip("Any diet")}.click()`); await sleep(150);
    }
    await ev(`${chip("Veg only")}.click()`); await sleep(250);
    await ev(`(() => { const el = document.querySelector('#menu-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'pizza'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(300);
    const wantSearch = items.filter((i) => i.dietType === "VEG" && (i.name.toLowerCase().includes("pizza") || (i.description ?? "").toLowerCase().includes("pizza"))).map((i) => i.name);
    if (!same(await dishNames(), wantSearch)) problem(`${w}px: search "pizza" with Veg only gave ${JSON.stringify(await dishNames())}, expected ${JSON.stringify(wantSearch)}`);
    await ev(`document.querySelector('button[aria-label="Clear search"]').click()`); await ev(`${chip("Any diet")}.click()`); await sleep(200);
    for (const [value, cmp] of [["price-low", (a, b) => (Number(a.price) || 1e9) - (Number(b.price) || 1e9)], ["price-high", (a, b) => Number(b.price) - Number(a.price)], ["name", (a, b) => a.name.localeCompare(b.name)]]) {
      await ev(`(() => { const s = document.querySelector('#menu-sort'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(300);
      const got = await ev(`${visible("main article")}.map((a) => (a.querySelector('h3 a') ?? a.querySelector('h3')).innerText.trim() + '|' + (a.innerText.match(/₹([\\d,.]+)/)?.[1].replace(/,/g, '') ?? 0))`); const want = [...items].sort(cmp).map((i) => `${i.name}|${Number(i.price)}`);
      // Equal prices may come in any order: compare the sorted key, not the names.
      const key = (n) => (value === "name" ? n.split("|")[0] : Number(n.split("|")[1]));
      if (JSON.stringify(got.map(key)) !== JSON.stringify(want.map(key))) problem(`${w}px: sort ${value} is wrong`);
    }
    await ev(`(() => { const s = document.querySelector('#menu-sort'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'recommended'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    // Photos: after scrolling through, every photo that started loading has finished, is visible and is not broken.
    await scrollThrough();
    // Wait for the photos that have started loading to finish (and their fade-in to end) before judging them.
    await page.waitFor(`${visible("main article img")}.every((i) => i.complete)`, "menu photos finished loading", 120000).catch(() => {});
    await sleep(900);
    const imgs = await ev(`(() => { const all = ${visible("main article img")}; return { total: all.length, broken: all.filter((i) => i.complete && i.naturalWidth === 0).length, hidden: all.filter((i) => i.complete && i.naturalWidth > 0 && getComputedStyle(i).opacity !== '1' && !/unavailable/i.test(i.closest('article').innerText)).length, pending: all.filter((i) => !i.complete).length }; })()`);
    if (imgs.broken || imgs.hidden || imgs.total < items.filter((i) => i.imageUrl).length) problem(`${w}px /menu photos: ${JSON.stringify(imgs)}`);
    const badges = await ev(`({ best: ${visible("main article")}.filter((a) => a.innerText.includes('Bestseller')).length > 0, was: ${visible("main article s")}.length > 0, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 })`);
    if (badges.best !== items.some((i) => i.bestseller) || badges.was !== items.some((i) => i.originalPrice) || badges.overflow) problem(`${w}px /menu: ${JSON.stringify(badges)}`);
    await ev("window.scrollTo(0, 0)"); await shot(`check-menu-${w}`);
    if (problems.length === before) pass(`${w}px /menu: all ${items.length} dishes in ${categories.length} sections; every filter, Veg only combined with search, and three sort orders all match the data; ${imgs.total} photos loaded, none broken`);
  }

  // ---------- customise a dish, add it, and check the server-priced cart ----------
  {
    const pizza = items.find((i) => i.slug === "chicken-tandoori") ?? items.find((i) => i.hasOptions && i.available);
    const detail = await get(`/api/v1/public/menu/items/${pizza.slug}`);
    const portion = detail.portions.at(-1); const addOn = detail.addOns[0];
    const unit = Number(portion.price) + Number(addOn?.price ?? 0);
    const chosen = addOn ? `${portion.name} + ${addOn.name}` : portion.name;
    await page.viewport(1440, 900);
    await ev(`try { localStorage.removeItem('cg-cart') } catch {}`);
    await page.go(`${BASE}/menu/item/${pizza.slug}`, 2500);
    await page.waitFor(`(() => { const r = document.querySelector('main input[type=radio]'); return !!r && Object.keys(r).some((k) => k.startsWith('__reactProps')); })()`, "dish page hydrated", 60000);
    await page.waitFor(`${visible("main button")}.some((b) => /Add to Cart/.test(b.innerText) && !b.disabled)`, "ordering open on the dish page", 30000);
    const info = await ev(`({ long: document.querySelector('main').innerText.includes(${JSON.stringify((detail.longDescription ?? detail.item.description ?? "").slice(0, 40))}), dietary: document.querySelector('main').innerText.includes(${JSON.stringify(detail.dietaryInfo ?? "")}), img: (() => { const i = ${visible("main img")}[0]; return !!i && i.naturalWidth > 0; })() })`);
    if (!info.long || !info.dietary || !info.img) problem(`dish page details ${JSON.stringify(info)}`);
    await ev(`[...document.querySelectorAll('main label')].filter((l) => l.getClientRects().length).find((l) => l.innerText.includes(${JSON.stringify(portion.name)})).click()`);
    if (addOn) await ev(`[...document.querySelectorAll('main label')].filter((l) => l.getClientRects().length).find((l) => l.innerText.includes(${JSON.stringify(addOn.name)})).click()`);
    await ev(`${visible('main button[aria-label^="Increase"]')}[0].click()`); await sleep(300);
    const label = await ev(`${visible("main button")}.find((b) => /Add to Cart/.test(b.innerText)).innerText.replace(/\\s+/g, ' ')`);
    const want = (unit * 2).toLocaleString("en-IN");
    if (!label.includes(`₹${want}`)) problem(`dish page total: "${label}", expected ₹${want} (${chosen}, × 2)`);
    await shot("check-dish-customised-1440");
    await ev(`${visible("main button")}.find((b) => /Add to Cart/.test(b.innerText)).click()`);
    await page.waitFor(`!!localStorage.getItem('cg-cart')`, "added to the cart");
    const line = JSON.parse(await ev(`localStorage.getItem('cg-cart')`)).lines[0];
    if (line.quantity !== 2 || line.portionName !== portion.name || line.addOnNames[0] !== addOn?.name) problem(`cart line ${JSON.stringify(line)}`);
    if (!(await ev(`${visible('a[href="/cart"]')}.some((a) => a.getAttribute('aria-label') === 'Cart, 2 items')`))) problem("the header cart count did not become 2");
    await page.go(BASE + "/cart", 2500);
    await page.waitFor(`!!document.querySelector('[data-testid=total-payable]') && /\\d/.test(document.querySelector('[data-testid=total-payable]').innerText)`, "server quote on the cart page", 60000);
    const cart = await ev(`({ total: document.querySelector('[data-testid=total-payable]').innerText.replace(/\\s+/g, ' '), text: document.querySelector('main').innerText })`);
    const quote = await (await fetch(API + "/api/v1/cart/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: [{ menuItemId: pizza.id, portionId: portion.id, addOnIds: addOn ? [addOn.id] : [], quantity: 2 }] }) })).json().catch(() => null);
    const serverTotal = quote?.data?.charges?.total ? Number(quote.data.charges.total).toLocaleString("en-IN") : null;
    if (!cart.text.includes(pizza.name) || !cart.text.includes(portion.name) || (addOn && !cart.text.includes(addOn.name))) problem("the cart does not list the dish with its chosen portion and add-on");
    if (!cart.total.includes(serverTotal ?? want)) problem(`cart total "${cart.total}", expected ₹${serverTotal ?? want}`);
    await shot("check-cart-1440");
    await ev(`localStorage.removeItem('cg-cart')`);
    if (!problems.some((p) => /dish page|cart/.test(p))) pass(`${pizza.name}: ${chosen} × 2 shows ₹${want}; the cart lists the choices and the server-priced total is ${cart.total.replace(/[^₹\d,.]/g, "")}`);
  }

  // ---------- layout from 320px to a large desktop ----------
  for (const [w, h] of [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1024, 768], [1440, 900], [1920, 1080], [2560, 1440]]) {
    await page.viewport(w, h);
    for (const path of ["/", "/menu", `/menu/${categories[0].slug}`, `/menu/item/${items[0].slug}`]) {
      const errorsBefore = page.errors.length;
      await page.go(BASE + path, 2500);
      await page.waitFor(`document.readyState === 'complete' && !!document.querySelector('main')`, path, 60000);
      await sleep(1000); await scrollThrough();
      const r = await ev(`(() => { const vw = document.documentElement.clientWidth; return { overflow: document.documentElement.scrollWidth > vw + 1,
        hidden: [...document.querySelectorAll('[data-reveal-state="pending"]')].filter((e) => e.getClientRects().length).length,
        broken: [...document.querySelectorAll('main img')].filter((i) => i.complete && i.naturalWidth === 0).length,
        small: [...document.querySelectorAll('main article button, main article a[class*="h-btn"]')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height < 33; }).length }; })()`);
      const errs = page.errors.slice(errorsBefore).filter((e) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource|401/.test(String(e)));
      if (r.overflow || r.hidden || r.broken || r.small || errs.length) problem(`${w}px ${path}: ${JSON.stringify(r)}${errs.length ? " console: " + String(errs[0]).slice(0, 160) : ""}`);
    }
    if ([390, 1440, 2560].includes(w)) { await page.go(BASE + "/", 2500); await sleep(1500); await shot(`check-home-${w}`); }
  }
  if (!problems.some((p) => /px \//.test(p))) pass("home, menu, a category and a dish page at 320, 375, 390, 430, 768, 1024, 1440, 1920 and 2560px: no sideways overflow, nothing left hidden, no broken photos, no console errors");

  // ---------- accessibility and reduced motion ----------
  for (const [w, path] of [[390, "/"], [1440, "/"], [390, "/menu"], [1440, "/menu"]]) {
    await page.viewport(w, 900); await page.go(BASE + path, 2500);
    await page.waitFor(`document.readyState === 'complete' && innerWidth === ${w}`, `page at ${w}px`, 60000);
    await sleep(2000); await scrollThrough(); await ev("window.scrollTo(0, 0)"); await sleep(600);
    if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
    const axe = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((v) => v.id + ' (' + v.impact + ' x' + v.nodes.length + '): ' + v.nodes[0].target.join(' ')))`);
    const width = await ev("innerWidth");
    for (const v of axe) problem(`axe ${path} @${w} (window ${width}px): ${v}`);
  }
  if (!problems.some((p) => p.startsWith("axe"))) pass("accessibility scan (WCAG A/AA) of the homepage and the menu at 390 and 1440px: no violations");
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.viewport(390, 844); await page.go(BASE + "/", 2500); await sleep(800); await scrollThrough();
  const rm = await ev(`({ pending: document.querySelectorAll('[data-reveal-state="pending"]').length, moving: [...document.querySelectorAll('main *')].filter((e) => { const s = getComputedStyle(e); return (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01) || parseFloat(s.transitionDuration) > 0.01; }).length,
    invisiblePhotos: [...document.querySelectorAll('main img')].filter((i) => i.complete && i.naturalWidth > 0 && getComputedStyle(i).opacity === '0').length })`);
  if (rm.pending || rm.moving || rm.invisiblePhotos) problem(`reduced motion: ${JSON.stringify(rm)}`); else pass("reduced motion: nothing hidden, nothing animating, photos shown immediately");
} finally {
  await page.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problems; screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
