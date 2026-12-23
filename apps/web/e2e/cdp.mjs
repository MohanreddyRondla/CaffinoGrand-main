// Minimal Chrome DevTools Protocol driver for headless Edge/Chrome (no extra dependencies).
import { spawn } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
  process.env.BROWSER_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(port = 9333) {
  const exe = CANDIDATES.find((p) => existsSync(p));
  if (!exe) throw new Error("No Chromium-based browser found; set BROWSER_PATH");
  const profile = mkdtempSync(join(tmpdir(), "cg-e2e-"));
  const proc = spawn(exe, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); }
    catch { await sleep(200); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const pending = new Map();
  const errors = [];
  const listeners = new Map();
  ws.addEventListener("message", (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const cb of listeners.get(msg.method)) cb(msg.params);
      if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    } else if (msg.method === "Runtime.exceptionThrown") {
      errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send("Page.enable");
  await send("Runtime.enable");
  const page = {
    send,
    errors,
    /** Subscribes to a CDP event (e.g. Fetch.requestPaused). */
    on(method, cb) { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(cb); },
    eval: async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value,
    async viewport(width, height = 900) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    },
    async go(url, settle = 1200) { await send("Page.navigate", { url }); await sleep(settle); },
    async waitFor(expr, label, timeout = 15000) {
      const t = Date.now();
      while (Date.now() - t < timeout) { if (await page.eval(expr)) return; await sleep(150); }
      throw new Error("Timed out waiting for " + label);
    },
    async screenshot(full = false) {
      const params = { format: "png" };
      if (full) {
        const h = await page.eval("Math.min(document.documentElement.scrollHeight, 8000)");
        const w = await page.eval("window.innerWidth");
        params.clip = { x: 0, y: 0, width: w, height: h, scale: 1 };
        params.captureBeyondViewport = true;
      }
      return Buffer.from((await send("Page.captureScreenshot", params)).data, "base64");
    },
    async close() { try { ws.close(); } catch {} proc.kill(); },
  };
  return page;
}
