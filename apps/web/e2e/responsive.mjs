// Responsive check: no horizontal overflow and touch-friendly targets at the reference widths.
// Usage: node e2e/responsive.mjs [baseUrl] [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./cdp.mjs";
import { cleanupMenu, psql, restoreBookingSetup, restoreHallSetup, seedBookingSetup, seedHallSetup, seedMenu } from "./fixtures.mjs";

const base = process.argv[2] ?? "http://localhost:3000";
const out = process.argv[3];
const WIDTHS = [360, 390, 768, 1024, 1440, 1920];
const PAGES = ["/", "/menu", "/menu/item/e2e-test-thali", "/about", "/contact", "/book-a-table", "/party-hall", "/privacy", "/cart", "/checkout", "/orders/1", "/bookings/1", "/party-hall/enquiries/1", "/no-such-page", "/login", "/account", "/admin/login", "/admin/orders", "/admin/bookings", "/admin/party-hall", "/admin/payments", "/unauthorized", "/dev/components", "/dev/admin-shell?role=owner", "/dev/admin-shell?role=kitchen"];

if (out) mkdirSync(out, { recursive: true });
seedMenu(); // so menu, category and item pages are measured with content
// The open Book a Table form (temporary E2E tables and hours), so it is measured with dates and slots.
let bookingBefore = null;
try { bookingBefore = seedBookingSetup(); } catch (e) { console.log("booking setup not seeded: " + e.message); }
let hallBefore = null;
try { hallBefore = seedHallSetup(); } catch (e) { console.log("hall setup not seeded: " + e.message); }
const page = await launch(9334);
// Content-Security-Policy violations are reported in the browser log; any one fails the run.
const cspViolations = [];
let currentUrl = "";
page.on("Log.entryAdded", (e) => { if (/Content Security Policy/i.test(e.entry.text)) cspViolations.push(currentUrl + " :: " + e.entry.text); });
await page.send("Log.enable");
// A filled cart (the test dishes), so /cart is measured with real rows; it lives in localStorage.
const ids = Object.fromEntries(psql("SELECT slug || '=' || id FROM menu_items WHERE slug LIKE 'e2e-test-%'").trim().split(/\s+/).map((r) => r.split("=")));
const cart = { fulfilment: "DRIVE_IN", couponCode: null, lines: [
  { key: "lassi", menuItemId: ids["e2e-test-lassi"], portionId: null, addOnIds: [], quantity: 2, note: null, name: "E2E Test Lassi", slug: "e2e-test-lassi", dietType: "VEG", imageUrl: null, portionName: null, addOnNames: [], unitPrice: "80.00" },
  { key: "thali", menuItemId: ids["e2e-test-thali"], portionId: null, addOnIds: [], quantity: 1, note: "Less spicy please, no onion", name: "E2E Test Thali", slug: "e2e-test-thali", dietType: "VEG", imageUrl: null, portionName: null, addOnNames: [], unitPrice: "200.00" },
] };
await page.go(base + "/cart", 800);
await page.eval(`localStorage.setItem("cg-cart", ${JSON.stringify(JSON.stringify(cart))})`);
let failures = 0;
try {
  for (const path of PAGES) {
    for (const w of WIDTHS) {
      await page.viewport(w);
      currentUrl = path + " @" + w;
      await page.go(base + path, 1500);
      const r = await page.eval(`(() => {
        const vw = window.innerWidth;
        const overflow = document.documentElement.scrollWidth - vw;
        const wide = [...document.querySelectorAll('body *')].filter(el => {
          const b = el.getBoundingClientRect(); const s = getComputedStyle(el);
          if (s.position === 'fixed' || b.width === 0) return false;
          let p = el.parentElement; while (p) { const ps = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(ps.overflowX)) return false; p = p.parentElement; }
          return b.right > vw + 1 || b.left < -1;
        }).slice(0, 3).map(el => el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 3).join('.'));
        const small = vw < 768 ? [...document.querySelectorAll('a[href], button, input, select, [role=radio], [role=switch]')].filter(el => {
          const b = el.getBoundingClientRect(); if (!b.width || getComputedStyle(el).visibility === 'hidden') return false;
          if (el.closest('dialog:not([open])') || el.classList.contains('sr-only')) return false;
          // Stretched link: an absolutely positioned ::after covers the whole card, so the card is the tap target.
          const after = getComputedStyle(el, '::after'); if (after.position === 'absolute' && after.content !== 'none') return false;
          return (b.width < 24 || b.height < 24) && !el.closest('p, li, dd, label');
        }).length : 0;
        return { overflow, wide, small };
      })()`);
      const ok = r.overflow <= 0;
      if (!ok) failures++;
      console.log(`${ok ? "PASS" : "FAIL"} ${path} @${w}px  overflow=${r.overflow}px${r.wide.length ? " culprits=" + r.wide.join(",") : ""}${r.small ? `  small-targets=${r.small}` : ""}`);
      if (out && [390, 768, 1024, 1440].includes(w)) {
        // Scroll through the page so lazy-loaded images (e.g. the footer logo) appear in the full-page capture.
        await page.eval(`(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } scrollTo(0, 0); await new Promise(r => setTimeout(r, 300)); })()`);
        const name = `${path.replace(/[/?=&]+/g, "_").replace(/^_|_$/g, "") || "home"}@${w}.png`;
        writeFileSync(join(out, name), await page.screenshot(true));
      }
    }
  }
  if (page.errors.length) { console.log("BROWSER ERRORS:\n" + [...new Set(page.errors)].slice(0, 10).join("\n")); }
} finally {
  await page.close();
  cleanupMenu();
  if (bookingBefore) restoreBookingSetup(bookingBefore);
  if (hallBefore) restoreHallSetup(hallBefore);
}
console.log(failures ? `${failures} layout failure(s)` : "All layouts fit without horizontal overflow");
const uniqueCsp = [...new Set(cspViolations)];
if (uniqueCsp.length) { console.log("CSP violations (" + uniqueCsp.length + "): " + uniqueCsp.slice(0, 20).join(" || ")); process.exitCode = 1; }
else console.log("No Content-Security-Policy violations on any page");
if (failures) process.exitCode = 1;
