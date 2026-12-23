import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
const OUT = "../../docs/design/screenshots/customer-animations"; mkdirSync(OUT, { recursive: true });
const page = await launch(9361); const ev = (e) => page.eval(e);
let bad = 0;
const measure = () => ev(`(() => { const hero = document.querySelector('main section'); const img = hero.querySelector('[role=img], img').closest('.parallax-soft'); const strip = hero.nextElementSibling; const btns = [...hero.querySelectorAll('a')].map((a) => a.getBoundingClientRect());
  const h = hero.getBoundingClientRect(), i = img.getBoundingClientRect(), s = strip.querySelector('ul').getBoundingClientRect(), mono = img.querySelector('img')?.getBoundingClientRect();
  return { imgH: Math.round(i.height), greenBelowImage: Math.round(Math.min(h.bottom, s.top) - i.bottom), stripOverlapsImage: s.top < i.bottom, gapButtonsToImage: Math.round(i.top - Math.max(...btns.map((b) => b.bottom))), imgInsideX: i.left >= 0 && i.right <= innerWidth + 1,
    monogramCentred: mono ? Math.abs((mono.left + mono.width / 2) - (i.left + i.width / 2)) < 2 : null, radius: getComputedStyle(img.firstElementChild).borderRadius, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    buttons: [...hero.querySelectorAll('a')].map((a) => a.innerText.trim()).join(' | '), imgOpacity: getComputedStyle(img.firstElementChild).opacity }; })()`);
try {
  // Phone widths from the smallest in use (320) through common sizes (344 fold, 360, 375, 390, 393, 412, 414, 430) to
  // large phones and small tablets (480, 540, 600), then phones held sideways, tablet and desktop.
  for (const [w, h] of [[320, 568], [344, 882], [360, 740], [375, 667], [390, 844], [393, 852], [412, 915], [414, 896], [430, 932], [480, 854], [540, 720], [600, 960], [667, 375], [844, 390], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.viewport(w, h);
    await page.go("http://localhost:3000/", 2500); await page.waitFor(`document.readyState === 'complete' && !!document.querySelector('main section')`, "home", 60000); await sleep(1500);
    const top = await measure();
    const text = await ev(`(() => { const hero = document.querySelector('main section'); const vw = document.documentElement.clientWidth; const els = [...hero.querySelectorAll('h1, p, a')];
      const rects = els.map((e) => e.getBoundingClientRect());
      const overlap = rects.some((a, i) => rects.some((b, j) => j > i && !els[i].contains(els[j]) && !els[j].contains(els[i]) && a.bottom > b.top + 1 && b.bottom > a.top + 1 && a.right > b.left + 1 && b.right > a.left + 1));
      return { outside: rects.filter((r) => r.left < -1 || r.right > vw + 1).length, clipped: els.filter((e) => e.scrollWidth > e.clientWidth + 1).length, overlap, btnMin: Math.min(...[...hero.querySelectorAll('a')].map((a) => a.getBoundingClientRect().height)), h1: Math.round(parseFloat(getComputedStyle(hero.querySelector('h1')).fontSize)), ratio: +({0}).toFixed(2) }; })()`.replace('{0}', '0'));
    await ev("window.scrollTo(0, 400)"); await sleep(500);
    const scrolled = await measure();
    await ev("window.scrollTo(0, 0)"); await sleep(300);
    const textOk = !text.outside && !text.clipped && !text.overlap && text.btnMin >= 44;
    const ok = textOk && !top.overflow && top.imgInsideX && !top.stripOverlapsImage && !scrolled.stripOverlapsImage && top.greenBelowImage >= 32 && scrolled.greenBelowImage >= (w >= 1280 ? 8 : 32) && top.imgOpacity === "1" && top.buttons === "Order Food | Book a Table | Book Party Hall" && (w >= 1280 || top.gapButtonsToImage >= 20) && top.monogramCentred !== false;
    if (!ok) bad++;
    console.log((ok ? "PASS " : "PROBLEM ") + w + "x" + h + " " + JSON.stringify({ h1: text.h1, textOutside: text.outside, clipped: text.clipped, overlap: text.overlap, imgH: top.imgH, greenBelowImage: top.greenBelowImage, afterScroll: scrolled.greenBelowImage, gapButtonsToImage: top.gapButtonsToImage, radius: top.radius, centred: top.monogramCentred, overflow: top.overflow }));
    if ([320, 360, 390, 430, 540, 768].includes(w)) { writeFileSync(join(OUT, `hero-refined-${w}-top.png`), await page.screenshot(false)); await ev("window.scrollTo(0, 330)"); await sleep(400); writeFileSync(join(OUT, `hero-refined-${w}-transition.png`), await page.screenshot(false)); }
  }
  await page.viewport(390, 800);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.go("http://localhost:3000/", 2500); await sleep(400);
  const r = await ev(`[...document.querySelectorAll('main section *')].filter((e) => { const s = getComputedStyle(e); return s.opacity === '0' || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01); }).length`);
  console.log((r ? "PROBLEM " : "PASS ") + "reduced motion: " + r + " hero elements hidden or animating"); if (r) bad++;
  const errs = page.errors.filter((e) => !/Failed to load resource/.test(String(e))); console.log((errs.length ? "PROBLEM " : "PASS ") + "console errors: " + errs.length); if (errs.length) bad++;
} finally { await page.close(); }
process.exit(bad ? 1 : 0);
