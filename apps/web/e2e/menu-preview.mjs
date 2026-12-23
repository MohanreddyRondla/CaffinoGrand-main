// Layout, behaviour and accessibility check of the customer Menu page against the menu the restaurant has
// actually published (the page is rendered on the server from the public menu API, so it is real data).
// It is read-only: every non-GET request to the API is blocked, the visitor is signed out, and the cart it
// fills lives only in this throw-away browser profile (the cart is browser storage until checkout).
// With an empty menu it checks the "being prepared" state instead. States that need more dishes than are
// published (several cards, an unavailable dish, a dish with options) are covered by the unit tests.
//
// Usage: node e2e/menu-preview.mjs [screenshot-dir]      (needs the web app on :3000 and the API on :8080)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const API = "http://localhost:8080";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/menu-redesign";
mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

let passed = 0; const problems = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

const get = async (path) => (await (await fetch(API + path)).json()).data;
const [categories, items, restaurant] = await Promise.all([get("/api/v1/public/menu/categories"), get("/api/v1/public/menu/items"), get("/api/v1/public/restaurant")]);
const orderingOpen = restaurant.ordering.acceptingOrders;
const simple = items.find((i) => i.available && !i.hasOptions && i.price);
console.log(`published menu: ${categories.length} categories (${categories.map((c) => c.name).join(", ")}), ${items.length} dishes; online ordering ${orderingOpen ? "open" : "closed"}`);

const page = await launch(9355);
await page.send("Fetch.enable", { patterns: [{ urlPattern: API + "/*" }] });
let blocked = 0;
page.on("Fetch.requestPaused", ({ requestId, request }) => {
  if (request.method === "GET" || request.method === "OPTIONS") return page.send("Fetch.continueRequest", { requestId });
  blocked++;
  return page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }); // nothing is ever written
});

const ev = (e) => page.eval(e);
const BAR = `document.querySelector('[data-sticky-actions]')`;
const shot = async (name, scrollTo) => {
  await ev(scrollTo ? `document.querySelector(${JSON.stringify(scrollTo)})?.scrollIntoView({ block: 'center' })` : `window.scrollTo(0, 0)`);
  await sleep(350);
  writeFileSync(join(OUT, name + ".png"), await page.screenshot(false));
};
const open = async (path = "/menu") => {
  await page.go(BASE + path, 2000);
  await page.waitFor(`!!document.querySelector('#menu-search') || document.body.innerText.includes('Our menu is being prepared')`, "menu " + path);
  if (await ev(`!!document.querySelector('#menu-search')`)) {
    // Hydrated (React is handling the search box) and the restaurant settings have arrived.
    await page.waitFor(`Object.keys(document.querySelector('#menu-search')).some((k) => k.startsWith('__reactProps'))`, "hydration", 30000);
    await page.waitFor(`!document.body.innerText.includes('Pickup orders only. Delivery coming soon.')`, "restaurant settings", 30000);
  }
  await sleep(700); // entrance animations
};
const type = (value) => ev(`(() => { const el = document.querySelector('#menu-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const visible = (sel) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length)`;
const cards = () => ev(`${visible("main article")}.map((a) => (a.querySelector('h3 a') ?? a.querySelector('h3')).innerText.trim())`);
const chip = (name) => `${visible('[aria-label="Filters"] button')}.find((b) => b.innerText.trim() === ${JSON.stringify(name)})`;
const layout = () => ev(`(() => {
  const vw = document.documentElement.clientWidth;
  const off = [...document.querySelectorAll('main *')].filter((e) => { if (e.closest('nav[aria-label="Menu categories"]')) return false; const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1); });
  const filters = ${visible('[aria-label="Filters"] button')}.map((b) => b.getBoundingClientRect());
  const clipped = ${visible("main h2, main h3, main article button, main article a, [aria-label=\"Filters\"] button, nav[aria-label=\"Menu categories\"] a, [data-sticky-actions] span")}.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.innerText.slice(0, 30));
  const small = ${visible("main button, main select, main input, main article a[class*=h-], nav[aria-label=\"Menu categories\"] a")}.filter((e) => { const r = e.getBoundingClientRect(); const pseudo = ['::before', '::after'].some((p) => getComputedStyle(e, p).content !== 'none'); return r.height + (pseudo ? 11 : 0) < 44; }).map((e) => (e.getAttribute('aria-label') || e.innerText || e.type).slice(0, 24) + ':' + Math.round(e.getBoundingClientRect().height));
  const imgs = ${visible("main article [class*=size-24], main article [class*=h-44]")}.map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); });
  const acts = ${visible("main article")}.map((a) => { const r = a.getBoundingClientRect(); const p = a.querySelector('.money, [class*=text-price]')?.getBoundingClientRect(); const b = [...a.querySelectorAll('button, a[aria-label]')].filter((x) => x.getClientRects().length).at(-1)?.getBoundingClientRect(); return !!p && !!b && p.right <= r.right + 1 && b.right <= r.right + 1 && b.left >= r.left - 1; });
  return { overflow: document.documentElement.scrollWidth > vw, off: off.length, offFirst: off[0] ? off[0].tagName + '.' + String(off[0].className).slice(0, 50) : null, clipped, small,
    filtersInside: filters.every((r) => r.left >= 0 && r.right <= vw + 1), filterCount: filters.length, imgs: [...new Set(imgs)], actionsInside: acts.every(Boolean),
    footerH: Math.round(document.querySelector('footer').getBoundingClientRect().height), search: document.querySelector('#menu-search').placeholder,
    banner: ${visible("main p")}.map((p) => p.innerText).find((t) => /Delivery coming soon|not open right now/.test(t)) ?? null };
})()`);

try {
  if (items.length === 0) {
    await page.viewport(390, 780);
    await open();
    if (!(await ev(`document.body.innerText.includes('Our menu is being prepared')`))) problem("empty menu: the 'being prepared' state is missing");
    else pass("the published menu is empty: the page says the menu is being prepared and lists no dishes");
    await shot("menu-390-empty-menu");
  } else {
    for (const w of [320, 360, 375, 390, 430, 768, 1440]) {
      const label = `${w}px`; const before = problems.length;
      await page.viewport(w, w < 768 ? 780 : 900);
      await ev(`try { localStorage.removeItem('cg-cart') } catch {}`);
      await open();

      // ---------- layout ----------
      const l = await layout();
      if (l.overflow || l.off) problem(`${label}: sideways overflow ${JSON.stringify({ off: l.off, first: l.offFirst })}`);
      if (l.clipped.length) problem(`${label}: clipped text ${JSON.stringify(l.clipped)}`);
      if (l.small.length) problem(`${label}: touch targets under 44px ${JSON.stringify(l.small)}`);
      if (!l.filtersInside || l.filterCount !== 4) problem(`${label}: filter chips cut off or missing ${JSON.stringify({ inside: l.filtersInside, n: l.filterCount })}`);
      if (l.imgs.length !== 1) problem(`${label}: dish images differ in size ${JSON.stringify(l.imgs)}`);
      if (!l.actionsInside) problem(`${label}: a price or action is outside its card`);
      if (l.search !== "Search dishes...") problem(`${label}: search placeholder "${l.search}"`);
      if (w < 768 && l.footerH > 330) problem(`${label}: the footer is ${l.footerH}px tall`);
      if (w < 768) {
        const want = orderingOpen ? [restaurant.ordering.selfPickup && "Self Pickup", restaurant.ordering.driveIn && "Drive-in Pickup"].filter(Boolean).join(" & ") + ". Delivery coming soon." : "Online ordering is not open right now. You can still browse the menu.";
        if (l.banner !== want) problem(`${label}: pickup notice "${l.banner}" but the settings say "${want}"`);
      }
      const shown = await cards();
      if ([...new Set(shown)].length !== items.length) problem(`${label}: ${[...new Set(shown)].length} dishes shown, ${items.length} published`);
      const cats = await ev(`${visible('nav[aria-label="Menu categories"] a')}.map((a) => a.innerText.trim())`);
      const wantCats = [w < 1024 ? "All" : "All dishes", ...categories.map((c) => c.name)];
      if (JSON.stringify(cats) !== JSON.stringify(wantCats)) problem(`${label}: categories ${JSON.stringify(cats)}, published ${JSON.stringify(wantCats)}`);
      if (await ev(`!!${BAR}`)) problem(`${label}: the cart bar is shown with an empty cart`);
      await shot(`menu-${w}-1-menu`);

      // ---------- search and filters ----------
      const word = items[0].name.split(" ")[0];
      await type(word);
      await page.waitFor(`!!document.querySelector('button[aria-label="Clear search"]')`, "clear button");
      if (!(await cards()).includes(items[0].name)) problem(`${label}: searching "${word}" does not find ${items[0].name}`);
      await type("zzzz-no-such-dish");
      await page.waitFor(`document.body.innerText.includes('No dishes match your filters')`, "no match state");
      await shot(`menu-${w}-2-no-search-results`, "#menu-search");
      await ev(`document.querySelector('button[aria-label="Clear search"]').click()`);
      await page.waitFor(`document.querySelector('#menu-search').value === '' && !document.querySelector('button[aria-label="Clear search"]')`, "search cleared");
      for (const [name, keep] of [["Veg only", (i) => i.dietType === "VEG"], ["Non-veg", (i) => i.dietType !== "VEG"], ["Available now", (i) => i.available]]) {
        await ev(`${chip(name)}.click()`); await sleep(200);
        const got = [...new Set(await cards())].sort(); const want = items.filter(keep).map((i) => i.name).sort();
        if (JSON.stringify(got) !== JSON.stringify(want)) problem(`${label}: "${name}" shows ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
        if (!(await ev(`${chip(name)}.getAttribute('aria-pressed') === 'true'`))) problem(`${label}: "${name}" is not marked as selected`);
        if (name === "Non-veg" && want.length === 0) await shot(`menu-${w}-3-filter-no-match`, '[aria-label="Filters"]');
        await ev(`${chip("Any diet")}.click()`); await sleep(150);
      }
      await ev(`(() => { const s = document.querySelector('#menu-sort'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'price-high'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200);
      const byPrice = [...new Set(await cards())]; const wantPrice = [...items].sort((a, b) => Number(b.price) - Number(a.price)).map((i) => i.name);
      if (JSON.stringify(byPrice) !== JSON.stringify(wantPrice)) problem(`${label}: price sort ${JSON.stringify(byPrice)}`);
      await ev(`(() => { const s = document.querySelector('#menu-sort'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'recommended'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);

      // ---------- add to cart, quantity, cart bar ----------
      if (orderingOpen && simple) {
        const addBtn = `${visible("main article button")}.find((b) => /^Add( to Cart)?: /.test(b.getAttribute('aria-label') || '') && b.getAttribute('aria-label').endsWith(${JSON.stringify(simple.name)}))`;
        await page.waitFor(`!!${addBtn}`, "Add button for " + simple.name);
        await ev(`${addBtn}.click()`);
        const qty = `${visible(`[role=group][aria-label=${JSON.stringify("Quantity of " + simple.name)}]`)}[0]`;
        await page.waitFor(`!!${qty} && ${qty}.querySelector('output').textContent === '1'`, "quantity control");
        await page.waitFor(`document.body.innerText.includes('added to your cart')`, "added message");
        await ev(`${qty}.querySelectorAll('button')[1].click()`);
        await page.waitFor(`${qty}.querySelector('output').textContent === '2'`, "quantity 2");
        const cart = JSON.parse(await ev(`localStorage.getItem('cg-cart')`));
        if (cart.lines.length !== 1 || cart.lines[0].quantity !== 2 || cart.lines[0].menuItemId !== simple.id || cart.lines[0].unitPrice !== simple.price) problem(`${label}: cart contents ${JSON.stringify(cart.lines)}`);
        const head = await ev(`${visible('a[href="/cart"]')}.map((a) => a.getAttribute('aria-label')).filter(Boolean)`);
        if (!head.includes("Cart, 2 items")) problem(`${label}: header cart link says ${JSON.stringify(head)}`);
        if (w < 1024) {
          await page.waitFor(`!!${BAR}`, "cart bar");
          const bar = await ev(`(() => { const b = ${BAR}; const s = getComputedStyle(b); return { text: b.innerText.replace(/\\n/g, ' | '), position: s.position, h: Math.round(b.getBoundingClientRect().height), href: b.querySelector('a').getAttribute('href') }; })()`);
          if (!/2 items\b.*in your cart/.test(bar.text) || bar.position !== "sticky" || bar.h > 84 || bar.href !== "/cart" || /₹/.test(bar.text)) problem(`${label}: cart bar ${JSON.stringify(bar)}`);
          await shot(`menu-${w}-4-in-cart`);
          await ev(`window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(400);
          const under = await ev(`(() => { const b = ${BAR}.getBoundingClientRect(); return [...document.querySelectorAll('main article, footer a')].filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.bottom > b.top + 1 && r.top < b.bottom - 1; }).length; })()`);
          if (under) problem(`${label}: at the end of the page the cart bar covers ${under} cards or footer links`);
          writeFileSync(join(OUT, `menu-${w}-5-end-of-page.png`), await page.screenshot(false));
        } else {
          if (await ev(`!!${BAR} && getComputedStyle(${BAR}).display !== 'none'`)) problem(`${label}: the mobile cart bar is shown on desktop`);
          await shot(`menu-${w}-4-in-cart`);
        }
        await ev(`window.scrollTo(0, 0)`); await sleep(200);
        await ev(`${qty}.querySelectorAll('button')[0].click()`); await sleep(150);
        await ev(`${visible(`[role=group][aria-label=${JSON.stringify("Quantity of " + simple.name)}]`)}[0].querySelectorAll('button')[0].click()`);
        await page.waitFor(`!!${addBtn} && !${BAR}`, "Add button back and cart bar gone");
        if (await ev(`localStorage.getItem('cg-cart')`)) problem(`${label}: the cart is not empty after removing the dish`);
      } else if (await ev(`${visible("main article button")}.some((b) => /^Add/.test(b.getAttribute('aria-label') || ''))`)) {
        problem(`${label}: an Add button is shown while online ordering is closed`);
      }

      // ---------- accessibility ----------
      if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
      const axe = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((v) => v.id + ' (' + v.impact + ' x' + v.nodes.length + '): ' + v.nodes[0].target.join(' ')))`);
      for (const v of axe) problem(`${label}: axe ${v}`);

      if (problems.length === before) pass(`${label}: no overflow or clipped text; all four filters visible; even images; 44px+ targets; search, filters and sort match the published menu; ${orderingOpen && simple ? `add → quantity → remove with the real cart${w < 1024 ? " and a sticky cart bar that covers nothing" : ""}; ` : ""}axe clean`);
    }

    // Category page and dish page (existing routes).
    await page.viewport(390, 780);
    await open(`/menu/${categories[0].slug}`);
    const inCat = items.filter((i) => i.categorySlug === categories[0].slug).map((i) => i.name).sort();
    const catShown = [...new Set(await cards())].sort();
    const current = await ev(`${visible('nav[aria-label="Menu categories"] a[aria-current="page"]')}.map((a) => a.innerText.trim())[0]`);
    if (JSON.stringify(catShown) !== JSON.stringify(inCat) || current !== categories[0].name) problem(`category page: shows ${JSON.stringify(catShown)}, current "${current}"`);
    else pass(`category page /menu/${categories[0].slug}: its ${inCat.length} dish(es), "${categories[0].name}" marked as current`);
    await shot("menu-390-6-category");
    await ev(`${visible("main article h3 a")}[0].click()`);
    await page.waitFor(`location.pathname === '/menu/item/${items.find((i) => i.name === catShown[0]).slug}'`, "dish page");
    await page.waitFor(`document.querySelector('main h1, main h2')?.innerText.length > 0`, "dish page content");
    pass("tapping a dish opens its existing detail page");

    // Short screen: the cart bar stops sticking.
    if (orderingOpen && simple) {
      await page.viewport(390, 420);
      await open();
      await ev(`${visible("main article button")}.find((b) => /^Add/.test(b.getAttribute('aria-label') || '')).click()`);
      await page.waitFor(`!!${BAR}`, "cart bar on a short screen");
      const pos = await ev(`getComputedStyle(${BAR}).position`);
      if (pos !== "static") problem(`short screen: the cart bar is ${pos}`); else pass("short screen (390×420): the cart bar no longer sticks");
      await ev(`localStorage.removeItem('cg-cart')`);
    }

    // Reduced motion.
    await page.viewport(390, 780);
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await open();
    const moving = await ev(`[...document.querySelectorAll('main *')].filter((e) => { const s = getComputedStyle(e); return (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01) || parseFloat(s.transitionDuration) > 0.01; }).length`);
    if (moving) problem(`reduced motion: ${moving} elements still animate or transition`); else pass("reduced motion: no animation or transition on the page");
    await page.send("Emulation.setEmulatedMedia", { features: [] });
  }

  if (blocked) console.log(`NOTE ${blocked} write request(s) to the API were blocked by this check`);
  const errors = page.errors.filter((e) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource/.test(String(e)));
  if (errors.length) problem("console errors: " + errors.slice(0, 5).join(" | ")); else pass("no browser console errors");
} finally {
  await page.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problems; screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
