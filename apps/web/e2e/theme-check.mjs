// Warm cream theme on the customer site. Read-only: it only loads pages (GET).
//   node e2e/theme-check.mjs        (site on http://localhost:3000)
//
// On every public customer route, at 375, 768 and 1440px, it checks that:
//   - the header (and the location bar and mobile app bar) is still deep green;
//   - the page background is the cream token, and no large deep-green block is left inside the page content
//     (small green elements such as buttons, chips and icons are expected; the footer is outside <main>);
//   - headings in the content are dark, not white;
//   - there is no sideways scroll;
// and runs an accessibility scan (contrast included) on each route at 1440px.
// Signed-in pages (My Account, notifications) use the same shell and are covered by their own checks.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.WEB_URL || "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "design", "screenshots", "cream-theme"); mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const ROUTES = [["home", "/"], ["menu", "/menu"], ["dish", null], ["book-a-table", "/book-a-table"], ["party-hall", "/party-hall"], ["about", "/about"], ["contact", "/contact"], ["login", "/login"], ["cart", "/cart"]];
const problems = []; const problem = (m) => { problems.push(m); console.log("  PROBLEM " + m); };
const page = await launch(9405); const ev = (e) => page.eval(e);

try {
  // A real dish page: the first dish linked from the menu.
  await page.viewport(1440, 900); await page.go(BASE + "/menu", 4000);
  await page.waitFor(`!!document.querySelector('main a[href^="/menu/item/"]')`, "menu", 90000);
  ROUTES.find((r) => r[0] === "dish")[1] = await ev(`document.querySelector('main a[href^="/menu/item/"]').getAttribute('href')`);

  for (const w of [1440, 768, 375]) {
    await page.viewport(w, 900);
    for (const [name, path] of ROUTES) {
      await page.go(BASE + path, 3500);
      await page.waitFor(`document.readyState === 'complete' && !!document.querySelector('main')`, name, 90000);
      const h = await ev("document.documentElement.scrollHeight");
      for (let y = 0; y < h; y += 600) { await ev(`window.scrollTo(0, ${y})`); await sleep(90); }
      await ev("window.scrollTo(0, 0)"); await sleep(900);
      const m = JSON.parse(await ev(`(() => {
        const rgb = (c) => (c.match(/\\d+(\\.\\d+)?/g) || []).slice(0, 4).map(Number);
        const dark = (c) => { const [r, g, b, a = 1] = rgb(c); return a > 0.5 && g > r && g > b && (0.2126 * r + 0.7152 * g + 0.0722 * b) < 110; };   // a deep green
        const bgOf = (e) => { let n = e; while (n) { const c = getComputedStyle(n).backgroundColor; const p = rgb(c); if (p.length && (p[3] ?? 1) > 0.5) return c; n = n.parentElement; } return 'rgb(255, 255, 255)'; };
        const main = document.querySelector('main');
        const bars = [...document.querySelectorAll('header, [class*="h-appbar"]')].filter((e) => e.getClientRects().length && !main.contains(e) || (e.className + '').includes('h-appbar'));
        const blocks = [...main.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width * r.height > 60000 && dark(getComputedStyle(e).backgroundColor) && !e.closest('[class*="h-appbar"]') && !e.querySelector('img') && e.tagName !== 'IMG'; })
          .map((e) => e.tagName + '.' + String(e.className).slice(0, 60) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height));
        const white = [...main.querySelectorAll('h1, h2, h3')].filter((e) => e.getClientRects().length && !e.closest('[class*="h-appbar"]')).filter((e) => { const [r, g, b] = rgb(getComputedStyle(e).color); return r > 235 && g > 235 && b > 235 && !dark(bgOf(e)); }).map((e) => e.textContent.trim().slice(0, 30));
        return JSON.stringify({ page: bgOf(main), bars: bars.map((e) => dark(bgOf(e))), blocks: blocks.slice(0, 4), white: white.slice(0, 4), scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth });
      })()`));
      const line = `${w}px ${name}: page ${m.page}, header green ${m.bars.every(Boolean) && m.bars.length > 0}, green blocks ${m.blocks.length}, white headings ${m.white.length}, scroll-x ${m.scrollX}`;
      console.log(line);
      if (!/rgb\(245, 240, 232\)|rgb\(251, 248, 242\)/.test(m.page)) problem(`${w}px ${name}: page background is ${m.page}, not cream`);
      // By design there is no bar on the sign-in page below 1024px (a close button instead) or on a dish page
      // on phones (a floating back button), so there is nothing to check there.
      const barless = (name === "login" && w < 1024) || (name === "dish" && w < 768);
      if (!barless && (!m.bars.length || !m.bars.every(Boolean))) problem(`${w}px ${name}: the header / app bar is not deep green`);
      if (m.blocks.length) problem(`${w}px ${name}: large green block(s) in the content: ${m.blocks.join(" | ")}`);
      if (m.white.length) problem(`${w}px ${name}: white heading(s) on a light background: ${m.white.join(" | ")}`);
      if (m.scrollX > 1) problem(`${w}px ${name}: scrolls sideways by ${m.scrollX}px`);
      if (w !== 768 || name === "home") writeFileSync(join(OUT, `${w}-${name}.png`), await page.screenshot(false));
      if (w === 1440) {
        if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
        const v = await ev(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((x) => x.id + ' (' + x.impact + ' x' + x.nodes.length + '): ' + x.nodes[0].target.join(' ').slice(0, 140)))`);
        for (const x of v) problem(`axe ${name}: ${x}`);
      }
    }
  }
  // The homepage further down, where the green bands used to be.
  await page.viewport(1440, 900); await page.go(BASE + "/", 4000); await page.waitFor(`!!document.querySelector('#offers')`, "home sections", 90000);
  for (const [name, sel] of [["offers", "#offers"], ["bookings", 'section[aria-label="Bookings"]']]) { await ev(`document.querySelector('${sel}').closest('section').scrollIntoView({ block: 'start' }); window.scrollBy(0, -88)`); await sleep(1500); writeFileSync(join(OUT, `1440-home-${name}.png`), await page.screenshot(false)); }
} finally { await page.close(); }
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nNo problems found.");
process.exit(problems.length ? 1 : 0);
