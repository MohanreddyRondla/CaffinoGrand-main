// Alignment and motion check for the customer homepage (second UI pass).
// Read-only: it only loads pages (GET). Run with the site on http://localhost:3000:  node e2e/ui-alignment-check.mjs
//
// At 375, 768, 1024 and 1440px it measures, on the real page:
//   - one left edge: header logo, hero heading, every section title, the first card of every row, footer;
//   - product cards: one width, one height per row, footers on one line per row, every action 112 × 40;
//   - carousels: arrows never over a card (and absent on small screens), no sideways page scroll, nothing
//     sticking out of the page;
//   - layout shift after load (CLS);
// and at 1440px the hover motion (4px lift, shadow on ::after, no "all" transitions) and frame times while
// the page scrolls and a card is hovered. Screenshots go to docs/design/screenshots/ui-alignment/.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.WEB_URL || "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "design", "screenshots", "ui-alignment"); mkdirSync(OUT, { recursive: true });
const problems = [];
const problem = (w, m) => { problems.push(`${w}px: ${m}`); console.log(`  PROBLEM ${m}`); };
const page = await launch(9381); const ev = (e) => page.eval(e);

try {
  for (const w of [375, 768, 1024, 1440]) {
    await page.viewport(w, 900);
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}" });
    await page.go(`${BASE}/`, 4000);
    await page.waitFor(`document.readyState === 'complete' && document.querySelectorAll('main article').length > 10`, "home", 90000);
    // Walk the page so every lazy photo loads and every reveal has played.
    const h = await ev("document.documentElement.scrollHeight");
    for (let y = 0; y < h; y += 450) { await ev(`window.scrollTo(0, ${y})`); await sleep(140); }
    await ev("window.scrollTo(0, 0)"); await sleep(1500);

    const m = JSON.parse(await ev(`(() => {
      const r = (e) => e.getBoundingClientRect(); const R = Math.round;
      const vw = document.documentElement.clientWidth;
      const gutter = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gutter'));
      const edges = { logo: R(r(document.querySelector('header a[href="/"] img, header a[href="/"] svg, header a[href="/"]')).left), hero: R(r(document.querySelector('main h1')).left),
        titles: [...new Set([...document.querySelectorAll('main h2[id]')].map((e) => R(r(e).left)))],
        firstCards: [...new Set([...document.querySelectorAll('ul[aria-roledescription="carousel"]')].filter((u) => u.querySelector('article')).map((u) => R(r(u.querySelector('article')).left)))],
        footer: R(r(document.querySelector('footer .container-page > *')).left) };
      const rows = [...document.querySelectorAll('ul[aria-roledescription="carousel"]')].filter((u) => u.querySelector('article')).map((u) => {
        const cards = [...u.querySelectorAll('article')];
        const foot = cards.map((a) => a.querySelector('.border-t'));
        const acts = cards.map((a) => a.querySelector('.border-t > :last-child')).filter(Boolean).map((b) => R(r(b).width) + 'x' + R(r(b).height));
        return { label: u.getAttribute('aria-label'), n: cards.length, widths: [...new Set(cards.map((a) => R(r(a).width)))], heights: [...new Set(cards.map((a) => R(r(a).height)))],
          footerTops: [...new Set(foot.map((f) => R(r(f).top - r(u).top)))], footerHeights: [...new Set(foot.map((f) => R(r(f).height)))], actions: [...new Set(acts)],
          photo: [...new Set(cards.map((a) => (r(a.firstElementChild).width / r(a.firstElementChild).height).toFixed(2)))] };
      });
      const arrows = [...document.querySelectorAll('button[aria-label^="Next:"], button[aria-label^="Previous:"]')].filter((b) => getComputedStyle(b).display !== 'none');
      const overlap = arrows.filter((b) => { const a = r(b); const t = r(b.parentElement.querySelector('ul')); /* only the part of a card that is visible inside the track counts */ return [...b.parentElement.querySelectorAll('article')].some((c) => { const k = r(c); const kl = Math.max(k.left, t.left), kr = Math.min(k.right, t.right); return kr > kl && a.left < kr && a.right > kl && a.top < k.bottom && a.bottom > k.top; }); }).length;
      const out = [...document.querySelectorAll('body *')].filter((e) => { const b = r(e); if (!b.width || getComputedStyle(e).position === 'fixed') return false; let p = e.parentElement; while (p) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') return false; p = p.parentElement; } return b.right > vw + 1 || b.left < -1; }).slice(0, 4).map((e) => e.tagName + '.' + String(e.className).slice(0, 50));
      const cats = [...document.querySelectorAll('ul[aria-label="Menu categories"] > li')]; const catRows = {}; cats.forEach((li) => { const t = R(r(li).top); (catRows[t] ??= []).push(R(r(li).left)); });
      const catInfo = Object.values(catRows).map((ls) => ({ n: ls.length, left: Math.min(...ls), right: vw - Math.max(...ls) - R(r(cats[0]).width) }));
      const banners = [...document.querySelectorAll('section[aria-label="Bookings"] > article')].map((a) => R(r(a).width) + 'x' + R(r(a).height));
      const offers = [...new Set([...document.querySelectorAll('#offers')].flatMap((h2) => [...h2.closest('section').querySelectorAll('li a')].filter((a) => r(a).height > 0).map((a) => R(r(a).height))))];
      const visit = [...document.querySelector('#visit-us').closest('section').querySelectorAll('.grid > [data-reveal]')].map((a) => R(r(a).width) + 'x' + R(r(a).height));
      const pending = document.querySelectorAll('[data-reveal-state="pending"]').length;
      const broken = [...document.querySelectorAll('main img')].filter((i) => i.complete && i.naturalWidth === 0).length;
      return JSON.stringify({ gutter, edges, rows, arrowsShown: arrows.length, overlap, scrollX: document.documentElement.scrollWidth - vw, out, catInfo, banners, offers, visit, pending, broken, cls: +window.__cls.toFixed(4) });
    })()`));

    console.log(`\n${w}px  gutter ${m.gutter}px`);
    console.log(`  left edges: logo ${m.edges.logo}, hero ${m.edges.hero}, titles ${m.edges.titles}, first cards ${m.edges.firstCards}, footer ${m.edges.footer}`);
    for (const k of ["hero", "footer", "logo"]) if (Math.abs(m.edges[k] - m.gutter) > 1) problem(w, `${k} left edge ${m.edges[k]} is not the gutter ${m.gutter}`);
    if (m.edges.titles.length !== 1 || Math.abs(m.edges.titles[0] - m.gutter) > 1) problem(w, `section titles do not share the gutter edge: ${m.edges.titles}`);
    if (m.edges.firstCards.length !== 1 || Math.abs(m.edges.firstCards[0] - m.gutter) > 1) problem(w, `first cards do not start at the title edge: ${m.edges.firstCards}`);
    const all = (k) => [...new Set(m.rows.flatMap((r) => r[k]))];
    console.log(`  ${m.rows.length} card rows: widths ${all("widths")}, photo ratio ${all("photo")}, actions ${all("actions")}, footer heights ${all("footerHeights")}`);
    for (const r of m.rows) {
      if (r.heights.length !== 1) problem(w, `"${r.label}": card heights differ ${r.heights}`);
      if (r.footerTops.length !== 1) problem(w, `"${r.label}": footers are not on one line ${r.footerTops}`);
    }
    if (all("widths").length !== 1) problem(w, `card widths differ ${all("widths")}`);
    if (all("actions").join() !== "112x40") problem(w, `card actions are not all 112x40: ${all("actions")}`);
    if (all("footerHeights").length !== 1) problem(w, `footer heights differ ${all("footerHeights")}`);
    console.log(`  arrows shown ${m.arrowsShown}, over a card ${m.overlap}; page scroll-x ${m.scrollX}; outside page ${m.out.length}; unrevealed ${m.pending}; broken photos ${m.broken}; CLS ${m.cls}`);
    if (m.overlap) problem(w, `${m.overlap} carousel arrow(s) cover a card`);
    if (w < 1024 && m.arrowsShown) problem(w, "arrows are shown below 1024px");
    if (m.scrollX > 1) problem(w, `page scrolls sideways by ${m.scrollX}px`);
    if (m.out.length) problem(w, `elements outside the page: ${m.out.join(" | ")}`);
    if (m.pending) problem(w, `${m.pending} element(s) never revealed`);
    if (m.broken) problem(w, `${m.broken} broken photo(s)`);
    if (m.cls > 0.1) problem(w, `layout shift ${m.cls}`);
    console.log(`  categories per row ${m.catInfo.map((c) => c.n)} (side margins ${m.catInfo.map((c) => c.left + "/" + c.right)}); banners ${m.banners}; offer card heights ${m.offers}; location cards ${m.visit}`);
    if (w >= 1024) for (const c of m.catInfo) if (Math.abs(c.left - c.right) > 2) problem(w, `a category row is not centred (${c.left}/${c.right})`);
    if (new Set(m.banners).size > 1) problem(w, `banners differ ${m.banners}`);
    if (m.offers.length > 1) problem(w, `offer cards differ in height ${m.offers}`);
    if (w >= 1024 && new Set(m.visit.map((v) => v.split("x")[1])).size > 1) problem(w, `location cards differ in height ${m.visit}`);

    for (const [name, sel] of [["hero", null], ["categories", "#explore-menu"], ["bestsellers", "#bestsellers"], ["offers", "#offers"], ["collection", "#col-pizza-burgers"], ["bookings", 'section[aria-label="Bookings"]'], ["visit", "#visit-us"]]) {
      if (sel) await ev(`(() => { const e = document.querySelector('${sel}'); (e.closest('section') ?? e).scrollIntoView({ block: 'start' }); window.scrollBy(0, -${w < 1024 ? 64 : 88}); })()`); else await ev("window.scrollTo(0, 0)");
      await sleep(900);
      writeFileSync(join(OUT, `${w}-${name}.png`), await page.screenshot(false));
    }
    await ev("window.scrollTo(0, document.documentElement.scrollHeight)"); await sleep(900);
    writeFileSync(join(OUT, `${w}-footer.png`), await page.screenshot(false));

    if (w === 1440) {
      // Hover motion on a real card (mouse moved by the browser, not a synthetic event).
      await ev(`document.querySelector('#bestsellers').closest('section').scrollIntoView({ block: 'center' })`); await sleep(900);
      const c = JSON.parse(await ev(`(() => { const a = document.querySelector('ul[aria-label="Bestsellers"] article'); const b = a.getBoundingClientRect(); const cs = getComputedStyle(a); return JSON.stringify({ x: b.left + 60, y: b.top + 60, prop: cs.transitionProperty, dur: cs.transitionDuration, translate: cs.translate, after: getComputedStyle(a, '::after').opacity, img: getComputedStyle(a.querySelector('img')).transitionProperty + ' ' + getComputedStyle(a.querySelector('img')).transitionDuration }); })()`));
      await ev(`window.__frames = []; window.__t = performance.now(); window.__raf = function f(n) { window.__frames.push(n - window.__t); window.__t = n; window.__id = requestAnimationFrame(f); }; window.__id = requestAnimationFrame(window.__raf)`);
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y }); await sleep(900);
      const hov = JSON.parse(await ev(`(() => { const a = document.querySelector('ul[aria-label="Bestsellers"] article'); return JSON.stringify({ translate: getComputedStyle(a).translate, after: getComputedStyle(a, '::after').opacity, scale: getComputedStyle(a.querySelector('img')).scale }); })()`));
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 }); await sleep(500);
      await ev("window.scrollTo({ top: 0 }); window.scrollTo({ top: 5000, behavior: 'smooth' })"); await sleep(2500);
      const f = JSON.parse(await ev(`(() => { cancelAnimationFrame(window.__id); const f = window.__frames.slice(2); const avg = f.reduce((a, b) => a + b, 0) / f.length; return JSON.stringify({ n: f.length, fps: +(1000 / avg).toFixed(1), worst: +Math.max(...f).toFixed(1), over33: f.filter((x) => x > 33.4).length }); })()`));
      console.log(`  card at rest: transitions "${c.prop}" ${c.dur}; photo "${c.img}"; translate ${c.translate}, shadow layer ${c.after}`);
      console.log(`  card hovered: translate ${hov.translate}, shadow layer ${hov.after}, photo scale ${hov.scale}`);
      console.log(`  frames while hovering and scrolling: ${f.n} frames, average ${f.fps} fps, worst frame ${f.worst}ms, frames over 33ms: ${f.over33}`);
      if (/\ball\b/.test(c.prop + c.img)) problem(w, "a card transition uses 'all'");
      if (/box-shadow/.test(c.prop)) problem(w, "the card still transitions box-shadow");
      if (hov.translate !== "0px -4px") problem(w, `hover lift is ${hov.translate}, expected 0px -4px`);
      if (hov.after !== "1") problem(w, `hover shadow layer opacity is ${hov.after}`);
      if (hov.scale !== "1.05") problem(w, `photo zoom is ${hov.scale}`);
    }
  }
} finally { await page.close(); }
console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nNo problems found.");
process.exit(problems.length ? 1 : 0);
