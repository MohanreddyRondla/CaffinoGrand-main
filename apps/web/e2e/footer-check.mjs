import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "design", "screenshots", "footer-redesign"); mkdirSync(OUT, { recursive: true });
const page = await launch(9389); const ev = (e) => page.eval(e); let bad = 0;
try {
  for (const w of [375, 768, 1024, 1440]) {
    await page.viewport(w, 900); await page.go("http://localhost:3000/", 4000); await page.waitFor(`document.querySelectorAll('main article').length > 10 && !!document.querySelector('footer nav')`, "home", 90000);
    await ev("window.scrollTo(0, document.documentElement.scrollHeight)"); await sleep(2500);
    const m = JSON.parse(await ev(`(() => { const R = Math.round; const f = document.querySelector('footer'); const r = (e) => e.getBoundingClientRect(); const g = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gutter'));
      const blocks = [...f.querySelectorAll('.container-page > *, .container-page > .grid > *')].filter((e) => r(e).width > 0);
      const cols = [...f.querySelectorAll('.container-page > .grid > *')].filter((e) => r(e).width > 0).map((e) => ({ t: (e.querySelector('h2')?.innerText ?? 'brand').trim().split('\\n')[0], x: R(r(e).left), y: R(r(e).top), w: R(r(e).width) }));
      const small = [...f.querySelectorAll('a, button')].filter((e) => r(e).width > 0 && getComputedStyle(e).opacity !== '0').filter((e) => r(e).height < (innerWidth < 1024 ? 43.5 : 35.5)).map((e) => e.innerText.trim().slice(0, 20) + ' ' + R(r(e).height));
      const headTops = [...new Set(cols.filter((c) => c.t !== 'brand').map((c) => c.y))];
      return JSON.stringify({ g, minLeft: Math.min(...blocks.map((e) => R(r(e).left))), cols, small, scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth, pending: f.querySelectorAll('[data-reveal-state="pending"]').length, h: R(r(f).height), headTops }); })()`));
    console.log(`${w}px gutter ${m.g}: left edge ${m.minLeft}; height ${m.h}; scroll-x ${m.scrollX}; targets under 44px (36px with a mouse, from 1024px): ${m.small.length ? m.small.join(", ") : "none"}; hidden ${m.pending}`);
    console.log("   " + m.cols.map((c) => `${c.t}@${c.x},${c.y} w${c.w}`).join(" | "));
    if (m.minLeft !== m.g || m.scrollX > 1 || m.small.length || m.pending) bad++;
    await ev(`document.querySelector('footer').scrollIntoView({ block: 'start' }); window.scrollBy(0, -${w < 1024 ? 70 : 130})`); await sleep(900);
    writeFileSync(join(OUT, `${w}-footer.png`), await page.screenshot(false));
    if (w === 375) { await ev("window.scrollTo(0, document.documentElement.scrollHeight)"); await sleep(700); writeFileSync(join(OUT, `375-footer-bottom.png`), await page.screenshot(false)); }
  }
} finally { await page.close(); }
console.log(bad ? `${bad} width(s) with problems` : "No problems found."); process.exit(bad ? 1 : 0);
