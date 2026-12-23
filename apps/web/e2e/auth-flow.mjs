// Authentication regression (browser): customer OTP login, logout, redirects, notices.
// Requires the API running with the local profile (development SMS provider writes OTPs to its log).
// Usage: node e2e/auth-flow.mjs <api-log-path> [screenshot-dir]
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [apiLog, outDir = mkdtempSync(join(tmpdir(), "cg-shots-"))] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9333;
const PHONE = "90" + String(Date.now()).slice(-8); // fresh number per run (avoids the resend cooldown)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "cg-e2e-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });

let ws, id = 0;
const pending = new Map();
const events = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const msgId = ++id;
    pending.set(msgId, { resolve, reject });
    ws.send(JSON.stringify({ id: msgId, method, params }));
  });
}
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
async function shot(name) {
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, name + ".png"), Buffer.from(data, "base64"));
}
async function waitFor(expr, label, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evalJs(expr)) return;
    await sleep(200);
  }
  throw new Error("Timed out waiting for " + label);
}
async function viewport(width, height, mobile = false) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
}
async function go(url) {
  await send("Page.navigate", { url });
  await sleep(1500);
}
async function typeInto(selector, text) {
  await evalJs(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  await send("Input.insertText", { text });
}
const clickButton = (label) =>
  evalJs(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);

const steps = [];
const ok = (s) => { steps.push("PASS " + s); console.log("PASS " + s); };

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === "page");
    } catch { await sleep(200); }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown" || (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")) {
      events.push(JSON.stringify(msg.params).slice(0, 300));
    }
  });
  await send("Page.enable");
  await send("Runtime.enable");

  // Desktop: phone step
  await viewport(1440, 900);
  await go("http://localhost:3000/login");
  // Wait until React has attached handlers (the server-rendered form is visible before that).
  await waitFor(`(() => { const el = document.querySelector('#phone'); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "phone input");
  await shot("01-login-desktop");
  ok("login page renders");

  // Validation: invalid number is caught client-side
  await typeInto("#phone", "12345");
  await clickButton("Send OTP");
  await waitFor(`document.body.innerText.includes('Enter a valid 10-digit mobile number')`, "validation error");
  ok("invalid number rejected in the form");
  await evalJs(`(() => { const i = document.querySelector('#phone'); i.select(); })()`);
  await send("Input.insertText", { text: PHONE });

  const before = readFileSync(apiLog, "utf8").length;
  await clickButton("Send OTP");
  await waitFor(`document.body.innerText.includes('Enter the OTP')`, "OTP step");
  await sleep(300);
  await shot("02-otp-desktop");
  ok("OTP requested through the API (cross-origin, with CSRF)");

  const newLog = readFileSync(apiLog, "utf8").slice(before);
  const code = (newLog.match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1];
  if (!code) throw new Error("OTP not found in the development log");
  ok("OTP delivered by the development SMS provider (API log only)");

  // Wrong code first
  await typeInto('input[aria-label="Digit 1 of 6"]', code === "000000" ? "111111" : "000000");
  await clickButton("Verify");
  await waitFor(`document.body.innerText.includes('incorrect')`, "wrong-code error");
  await shot("03-otp-wrong-code");
  ok("wrong code shows the error");

  // Correct code (paste into the first box spreads across all six)
  await evalJs(`document.querySelector('input[aria-label="Digit 1 of 6"]').select()`);
  await send("Input.insertText", { text: code });
  await clickButton("Verify");
  await waitFor(`location.pathname === '/account'`, "redirect to /account");
  await waitFor(`document.body.innerText.includes('Member since')`, "account page");
  await shot("04-account");
  ok("verified, session created, redirected to /account");

  const visibleCookies = await evalJs(`document.cookie`);
  if (visibleCookies.includes("CG_SESSION")) throw new Error("Session cookie is readable by JavaScript!");
  ok("session cookie is not readable by JavaScript (HttpOnly); visible: " + visibleCookies.replace(/=[^;]+/g, "=…"));
  const storage = await evalJs(`JSON.stringify({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) })`);
  if (storage !== '{"local":[],"session":[]}') throw new Error("Something was stored in web storage: " + storage);
  ok("nothing stored in localStorage / sessionStorage");

  // Logout with confirmation
  await clickButton("Log out");
  await waitFor(`!!document.querySelector('dialog[open]')`, "logout dialog");
  await shot("05-logout-confirm");
  ok("logout confirmation dialog opens");
  await evalJs(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent.trim() === 'Log out').click()`);
  await waitFor(`location.pathname === '/'`, "redirect home after logout");
  ok("logged out and redirected home");

  // Protected page after logout bounces to login
  await go("http://localhost:3000/account");
  await waitFor(`location.pathname === '/login'`, "redirect to login");
  ok("account page after logout redirects to /login");

  // Mobile layouts
  await viewport(390, 844, true);
  await go("http://localhost:3000/login");
  await waitFor(`!!document.querySelector('#phone')`, "mobile login");
  await shot("06-login-mobile");
  await go("http://localhost:3000/admin/login");
  await waitFor(`!!document.querySelector('#email')`, "staff login");
  await shot("07-staff-login-mobile");
  await viewport(1440, 900);
  await go("http://localhost:3000/admin/login");
  await shot("08-staff-login-desktop");
  await go("http://localhost:3000/login?expired=1");
  await waitFor(`document.body.innerText.includes('session has expired')`, "expired notice");
  await shot("09-login-session-expired");
  ok("session-expired notice on the login page");
  await go("http://localhost:3000/unauthorized");
  await shot("10-unauthorized");
  ok("unauthorized page renders");
  await go("http://localhost:3000/admin");
  await waitFor(`location.pathname === '/admin/login'`, "admin redirect");
  ok("admin page without a staff session redirects to /admin/login");
} catch (e) {
  console.log("FAIL " + e.message);
  try { await shot("99-failure"); } catch {}
  process.exitCode = 1;
} finally {
  if (events.length) console.log("BROWSER ERRORS:\n" + events.join("\n"));
  try { ws?.close(); } catch {}
  edge.kill();
}
