// Visual and layout check of the My Account area without a customer login and without touching any database.
// The customer's own API calls (/api/v1/customers/me...) are answered inside the browser with obvious test data,
// so the page renders exactly as for a signed-in customer; no request for customer data reaches the API.
//
// Usage: node e2e/account-preview.mjs [screenshot-dir]      (needs the web app on http://localhost:3000)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/account-redesign";
mkdirSync(OUT, { recursive: true });

const PROFILE = { id: "preview", phone: "+919000000001", fullName: "Test Customer", email: "test.customer@example.com", vehicleNumber: null, vehicleDescription: null, memberSince: "2026-01-15T10:00:00Z" };
const STUBS = [
  ["/api/v1/customers/me/addresses", []],
  ["/api/v1/customers/me/orders", []],
  ["/api/v1/customers/me/bookings", { tableBookings: [], partyHallEnquiries: [] }],
  ["/api/v1/customers/me/notification-preferences", []],
  ["/api/v1/customers/me", PROFILE],
];

let passed = 0; const problems = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

const page = await launch(9347);
await page.send("Fetch.enable", { patterns: [{ urlPattern: "*/api/v1/customers/me*" }] });
page.on("Fetch.requestPaused", ({ requestId, request }) => {
  const path = new URL(request.url).pathname;
  const stub = STUBS.find(([p]) => path === p);
  const cors = [
    { name: "Access-Control-Allow-Origin", value: BASE }, { name: "Access-Control-Allow-Credentials", value: "true" },
    { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Content-Type", value: "application/json" },
  ];
  if (request.method !== "GET" || !stub) { page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }); return; } // nothing is ever written
  const body = Buffer.from(JSON.stringify({ success: true, data: stub[1], timestamp: new Date().toISOString() })).toString("base64");
  page.send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: cors, body });
});

const shot = async (name) => writeFileSync(join(OUT, name + ".png"), await page.screenshot(true));
const layout = () => page.eval(`(() => {
  const vw = document.documentElement.clientWidth;
  const off = [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1); }).length;
  const clipped = [...document.querySelectorAll('main a, main h2, main p, main dd')].filter((e) => e.scrollWidth > e.clientWidth + 1).length;
  return { overflow: document.documentElement.scrollWidth > vw, off, clipped, footer: !!document.querySelector('footer'),
    tabs: [...document.querySelectorAll('nav')].filter((n) => n.getClientRects().length && getComputedStyle(n).overflowX === 'auto').length,
    gap: Math.round(document.documentElement.scrollHeight - document.querySelector('main').getBoundingClientRect().bottom - scrollY) };
})()`);

try {
  for (const [w, label] of [[1440, "desktop"], [768, "tablet"], [390, "mobile"]]) {
    await page.viewport(w, w < 768 ? 844 : 900);
    await page.go(BASE + "/account", 1500);
    await page.waitFor(`document.body.innerText.includes('Member since')`, "account home " + w);
    await sleep(700); // entrance animations finished
    const home = await page.eval(`(() => {
      const card = document.querySelector('section[aria-labelledby="my-profile-title"]'); const r = card.getBoundingClientRect();
      return { text: card.innerText, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight,
        edit: card.querySelector('a[href="/account/profile"]')?.innerText.trim(),
        links: [...document.querySelectorAll('nav[aria-label="Account sections"] a')].map((a) => a.getAttribute('href') + '|' + Math.round(a.getBoundingClientRect().height)),
        sideNav: [...document.querySelectorAll('nav[aria-label="Account"]')].filter((n) => n.getClientRects().length).length,
        logout: [...document.querySelectorAll('main button')].some((b) => /log out/i.test(b.innerText)) };
    })()`);
    const l = await layout();
    await shot(`account-home-${w}`);
    for (const t of ["My Profile", "Test Customer", "+91 90000 00001", "test.customer@example.com", "Member since", "15 Jan 2026"]) if (!home.text.toLowerCase().includes(t.toLowerCase())) problem(`${label}: profile card is missing "${t}": ${home.text.replace(/\n/g, " / ")}`);
    if (home.bottom > home.vh) problem(`${label}: the profile card is not fully visible without scrolling (${home.bottom} > ${home.vh})`);
    if (home.edit !== "Edit Profile") problem(`${label}: no Edit Profile action`);
    if (home.links.map((x) => x.split("|")[0]).join() !== "/account/addresses,/account/orders,/account/bookings,/account/settings") problem(`${label}: section cards ${home.links}`);
    if (home.links.some((x) => Number(x.split("|")[1]) < 44)) problem(`${label}: a section card is shorter than 44px ${home.links}`);
    if (home.sideNav || l.tabs) problem(`${label}: a tab bar or side navigation is shown on the account home`);
    if (!home.logout) problem(`${label}: no Log out button`);
    if (l.footer) problem(`${label}: the website footer is on the account page`);
    if (l.overflow || l.off || l.clipped) problem(`${label}: overflow ${JSON.stringify(l)}`);
    if (l.gap > 4) problem(`${label}: ${l.gap}px of blank space after the content`);
    pass(`${label} (${w}px): My Profile visible at once with name, mobile, email and member since; four section cards; Log out; no footer, no tabs, no overflow or clipped text`);

    for (const [path, ready] of [["/account/profile", "Save changes"], ["/account/addresses", "No saved addresses"], ["/account/orders", "No orders yet"], ["/account/bookings", "No party hall enquiries yet"], ["/account/settings", "Log out"]]) {
      await page.go(BASE + path, 1200);
      await page.waitFor(`document.querySelector('main').innerText.includes(${JSON.stringify(ready)})`, path + " " + w);
      const s = await layout();
      const nav = await page.eval(`({ side: [...document.querySelectorAll('nav[aria-label="Account"]')].filter((n) => n.getClientRects().length).length,
        back: [...document.querySelectorAll('a[aria-label="Back"]')].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('href')).join() })`);
      if (s.footer || s.overflow || s.off || s.tabs) problem(`${label} ${path}: ${JSON.stringify(s)}`);
      if (w >= 1024 ? nav.side !== 1 : nav.side !== 0) problem(`${label} ${path}: side navigation count ${nav.side}`);
      if (w < 768 && nav.back !== "/account") problem(`${label} ${path}: back goes to "${nav.back}"`);
      if (path === "/account/profile" || path === "/account/orders") await shot(`account-${path.split("/").pop()}-${w}`);
    }
    pass(`${label}: all five section pages load without footer, tabs or overflow` + (w < 768 ? "; the back arrow returns to My Account" : w >= 1024 ? "; vertical side navigation" : ""));
  }

  // Navigation by clicking, at phone width.
  await page.go(BASE + "/account", 1500);
  await page.waitFor(`!!document.querySelector('nav[aria-label="Account sections"] a')`, "cards");
  for (const href of ["/account/addresses", "/account/orders", "/account/bookings", "/account/settings", "/account/profile"]) {
    await page.eval(`document.querySelector('main a[href="${href}"]').click()`);
    await page.waitFor(`location.pathname === '${href}'`, "navigate to " + href);
    await page.eval(`[...document.querySelectorAll('a[aria-label="Back"]')].find((a) => a.getClientRects().length).click()`);
    await page.waitFor(`location.pathname === '/account'`, "back to the account home");
    await page.waitFor(`!!document.querySelector('main a[href="${href}"]')`, "account home again");
  }
  pass("every section card and Edit Profile open their page, and Back returns to My Account");

  // Reduced motion: no entrance animation.
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await page.go(BASE + "/account", 1500);
  await page.waitFor(`document.body.innerText.includes('Member since')`, "reduced motion");
  const moving = await page.eval(`[...document.querySelectorAll('main *')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01; }).length`);
  if (moving) problem(`reduced motion: ${moving} elements still animate`); else pass("reduced motion: nothing animates");
  await page.send("Emulation.setEmulatedMedia", { features: [] });

  // The footer is hidden only in the account area.
  await page.viewport(1440);
  for (const path of ["/", "/menu", "/contact"]) {
    await page.go(BASE + path, 2000);
    await page.waitFor(`!!document.querySelector('main')`, path);
    if (!(await page.eval(`!!document.querySelector('footer')`))) problem(`the footer is missing on ${path}`);
  }
  pass("the website footer is still on /, /menu and /contact");

  const errors = page.errors.filter((e) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource/.test(String(e)));
  if (errors.length) problem("console errors: " + errors.slice(0, 5).join(" | ")); else pass("no browser console errors");
} finally {
  await page.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problems; screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
