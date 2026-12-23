// Captures the staff sign-in page at desktop, tablet and mobile for design review.
// Usage: node e2e/staff-login-shots.mjs [baseUrl] [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const base = process.argv[2] ?? "http://localhost:3000";
const out = process.argv[3] ?? "../../docs/design/screenshots/staff-login";
mkdirSync(out, { recursive: true });
const page = await launch(9337);
const save = async (name, buf) => { writeFileSync(join(out, name + ".png"), buf); console.log("saved " + name); };
const shot = async (name) => { await sleep(600); await save(name, await page.screenshot(false)); };

// Layout facts worth asserting on the live page (no horizontal scroll, one logo, white card on green).
const facts = () =>
  page.eval(`(() => {
    const imgs = [...document.querySelectorAll('img[alt="Caffino Grand"]')];
    const card = document.querySelector('main form#staff-login')?.parentElement ?? null;
    const panel = card?.parentElement ?? null;
    return {
      logos: imgs.length,
      logoWidth: imgs[0] ? Math.round(imgs[0].getBoundingClientRect().width) : 0,
      cardBg: card ? getComputedStyle(card).backgroundColor : null,
      cardRadius: card ? getComputedStyle(card).borderRadius : null,
      panelBg: panel ? getComputedStyle(panel).backgroundColor : null,
      cardInsideViewport: card ? card.getBoundingClientRect().right <= window.innerWidth + 1 : null,
      noHorizontalScroll: document.documentElement.scrollWidth <= window.innerWidth + 1,
    };
  })()`);

const sizes = [
  ["desktop-1440", 1440, 900],
  ["tablet-768", 768, 1024],
  ["mobile-390", 390, 844],
];

try {
  for (const [name, w, h] of sizes) {
    await page.viewport(w, h);
    await page.go(base + "/admin/login", 2200);
    await page.waitFor("!!document.querySelector('form#staff-login')", "staff login form");
    console.log(name, JSON.stringify(await facts()));
    await shot("01-" + name);
  }

  // Password reveal on desktop.
  await page.viewport(1440, 900);
  await page.go(base + "/admin/login", 2200);
  await page.eval(`(() => { const p = document.getElementById('password'); p.value = 'demo-password'; p.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(200);
  await shot("02-desktop-filled");
  await page.eval(`document.querySelector('button[aria-label="Show password"]').click()`);
  await sleep(400);
  await shot("03-desktop-password-shown");

  // Reduced motion: everything should render in its final state immediately.
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.viewport(1440, 900);
  await page.go(base + "/admin/login", 2200);
  await shot("04-desktop-reduced-motion");
  await page.send("Emulation.setEmulatedMedia", { features: [] });

  if (page.errors.length) console.log("BROWSER ERRORS:\n" + [...new Set(page.errors)].join("\n"));
  else console.log("no browser errors");
} finally {
  await page.close();
}
