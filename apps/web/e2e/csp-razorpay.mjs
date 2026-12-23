// Loads the REAL Razorpay Checkout (https://checkout.razorpay.com/v1/checkout.js) on a customer page with the
// site's Content-Security-Policy enforced and reports any CSP violation. Needs internet; no keys, no payment:
// Checkout is opened with a dummy key, so Razorpay shows its own error inside its frame — only the parent
// page's CSP is being checked. Also confirms admin pages block Checkout.
//
// Usage: node e2e/csp-razorpay.mjs [baseUrl]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const page = await launch(9351);
const log = [];
page.on("Log.entryAdded", (e) => log.push(e.entry.text));
await page.send("Log.enable");
const dialogs = [];
page.on("Page.javascriptDialogOpening", (d) => { dialogs.push(d.message); page.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => undefined); });
let failed = false;
try {
  const csp = (await fetch(BASE + "/menu")).headers.get("content-security-policy");
  console.log("CSP (customer): " + csp);
  await page.viewport(1280, 900);
  await page.go(BASE + "/menu", 2500);
  console.log("page loaded");
  const loaded = await page.eval(`new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(!!window.Razorpay);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  })`);
  console.log("script loaded: " + loaded);
  if (!loaded) throw new Error("checkout.js did not load on a customer page");
  await page.eval(`new window.Razorpay({ key: 'rzp_test_cspcheck0000', amount: 100, currency: 'INR', name: 'Caffino Grand', order_id: 'order_cspcheck0000' }).open(); true`);
  await sleep(8000);
  const frames = await page.eval(`[...document.querySelectorAll('iframe')].map(f => f.src.split('?')[0])`);
  console.log("frames: " + JSON.stringify(frames) + (dialogs.length ? " dialogs: " + JSON.stringify(dialogs) : ""));
  if (!frames.some((f) => f.startsWith("https://api.razorpay.com/"))) throw new Error("Checkout frame did not open");
  const violations = log.filter((t) => /Content Security Policy/i.test(t));
  if (violations.length) throw new Error("CSP violations on the customer page:\n" + violations.join("\n"));
  console.log("PASS real Razorpay Checkout loads and opens its frame under the customer CSP with no violations");

  await page.go(BASE + "/admin/login", 2500);
  log.length = 0;
  const adminLoaded = await page.eval(`new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js?admin';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  })`);
  if (adminLoaded) throw new Error("Admin pages must not allow Razorpay Checkout");
  console.log("PASS admin pages block Razorpay Checkout (" + (log.find((t) => /Content Security Policy/.test(t)) ? "CSP violation reported" : "blocked") + ")");
} catch (e) {
  console.error("FAIL " + e.message);
  failed = true;
} finally {
  await page.close();
}
process.exitCode = failed ? 1 : 0;
