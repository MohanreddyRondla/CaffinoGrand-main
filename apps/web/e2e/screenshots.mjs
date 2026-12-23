// Captures the reusable component states from the dev gallery for review.
// Usage: node e2e/screenshots.mjs [baseUrl] [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const base = process.argv[2] ?? "http://localhost:3000";
const out = process.argv[3] ?? "../../docs/design/screenshots/phase-4";
mkdirSync(out, { recursive: true });
const page = await launch(9336);
const save = async (name, buf) => { writeFileSync(join(out, name + ".png"), buf); console.log("saved " + name); };

async function section(id, name) {
  await page.eval("document.querySelectorAll('header').forEach(h => h.style.position = 'static')");
  const rect = await page.eval(`(() => { const el = document.getElementById(${JSON.stringify(id)}); el.scrollIntoView(); const b = el.getBoundingClientRect(); return { x: b.x, y: b.y + window.scrollY, w: b.width, h: b.height }; })()`);
  await sleep(400);
  const { data } = await page.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: rect.x - 16, y: rect.y - 16, width: rect.w + 32, height: rect.h + 32, scale: 1 } });
  await save(name, Buffer.from(data, "base64"));
}
const click = (text) => page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(${JSON.stringify(text)})); b.scrollIntoView({block:'center'}); b.click(); return !!b; })()`);
const viewportShot = async (name) => { await sleep(500); await save(name, await page.screenshot(false)); };

try {
  await page.viewport(1440, 900);
  await page.go(base + "/dev/components", 2500);
  await page.waitFor("!!document.getElementById('buttons')", "gallery");
  for (const [id, name] of [["buttons", "01-buttons"], ["fields", "02-form-fields"], ["chips-badges", "03-chips-badges-status"], ["food", "04-food-cards"], ["booking", "05-booking"], ["feedback", "06-loading-empty-pagination"]]) {
    await section(id, name);
  }
  await click("Open modal"); await viewportShot("07-modal"); await page.eval("document.querySelector('dialog[open] button[aria-label=Close]').click()");
  await click("Confirm (danger)"); await viewportShot("08-confirm-dialog"); await click("Cancel");
  await click("Open drawer"); await viewportShot("09-drawer"); await click("Cancel");
  await click("Success toast"); await click("Error toast"); await viewportShot("10-toasts");

  await page.viewport(390, 844);
  await page.go(base + "/dev/components", 2500);
  await page.eval("window.scrollTo(0,0)");
  await viewportShot("11-mobile-header");
  await page.eval("document.querySelector('button[aria-label=\"Open menu\"]').click()");
  await viewportShot("12-mobile-menu-drawer");

  await page.viewport(1440, 900);
  await page.go(base + "/dev/admin-shell?role=manager", 2500);
  await page.eval("document.querySelector('button[aria-haspopup=menu]').click()");
  await viewportShot("13-admin-manager-user-menu");
  await page.viewport(1440, 900);
  await page.go(base + "/dev/admin-shell?role=kitchen", 2500);
  await viewportShot("14-admin-kitchen-desktop");
  await page.viewport(390, 844);
  await page.go(base + "/dev/admin-shell?role=owner", 2500);
  await page.eval("document.querySelector('button[aria-label=\"Open admin menu\"]').click()");
  await viewportShot("15-admin-mobile-menu");
  if (page.errors.length) console.log("BROWSER ERRORS:\n" + [...new Set(page.errors)].join("\n"));
} finally {
  await page.close();
}
