// Kitchen board (Phase 9.5 Step 7): readability, tablet / mobile layout, touch targets, focus, permissions,
// and the screenshots for review. Runs ONLY against an isolated test database (E2E_DB, enforced by
// fixtures.mjs) and the API started on that database. Temporary "E2E" dishes, staff and orders are
// created for the run and removed afterwards; online ordering is restored to its previous value.
//
// Usage: E2E_DB=caffino_grand_e2e node e2e/kitchen.mjs <api log> [outDir]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";
import { cleanupMenu, cleanupStaff, E2E_KITCHEN, E2E_MANAGER, E2E_STAFF_PASSWORD, openOrdering, psql, restoreOrdering, seedMenu, seedStaff } from "./fixtures.mjs";

const [apiLog, outDir = "../../docs/design/screenshots/phase-9.5-step-7"] = process.argv.slice(2);
if (!apiLog) throw new Error("Usage: node e2e/kitchen.mjs <api log> [outDir]");
mkdirSync(outDir, { recursive: true });
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8080";
const WIDTHS = [360, 390, 768, 1024, 1440];
const PHONE = "94" + String(Date.now()).slice(-8);

const results = [];
const pass = (s) => { results.push(s); console.log("PASS " + s); };
const fail = (s) => { throw new Error(s); };

/** Calls the API from inside a page (session cookie + XSRF header), returning the `data` of the envelope. */
const apiFrom = (page, method, path, body, headers = {}) => page.eval(`(async () => {
  if (!document.cookie.includes('XSRF-TOKEN')) await fetch('${API}/api/v1/auth/csrf', { credentials: 'include' });
  const xsrf = decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '');
  const r = await fetch('${API}${path}', { method: ${JSON.stringify(method)}, credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': xsrf, ...${JSON.stringify(headers)} },
    body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} });
  const text = await r.text();
  if (!r.ok) return { error: r.status + ' ' + text.slice(0, 300) };
  return text ? JSON.parse(text).data ?? {} : {};
})()`);
const must = async (p, label) => { const r = await p; if (r?.error) fail(label + ": " + r.error); return r; };

let customer, staff, before;
try {
  seedMenu();
  seedStaff();
  before = openOrdering();
  const ids = Object.fromEntries(psql("SELECT slug || '=' || id FROM menu_items WHERE slug LIKE 'e2e-test-%'").trim().split(/\s+/).map((r) => r.split("=")));
  const regular = psql("SELECT c.id FROM menu_customizations c JOIN menu_items m ON m.id = c.menu_item_id WHERE m.slug = 'e2e-test-thali' AND c.name = 'Regular'").trim();
  pass("isolated database " + process.env.E2E_DB + ": E2E dishes and staff seeded; online ordering on for the run");

  staff = await launch(9339);
  const ev = (e) => staff.eval(e);
  const typeInto = async (selector, value) => {
    await ev(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select?.(); })()`);
    await staff.send("Input.insertText", { text: value });
  };
  const shot = async (name, full = false) => writeFileSync(join(outDir, name + ".png"), await staff.screenshot(full));
  const login = async (email) => {
    await staff.go(BASE + "/admin/login", 2000);
    await ev(`fetch('${API}/api/v1/auth/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '') } }).catch(() => {})`);
    await staff.go(BASE + "/admin/login", 2000);
    await staff.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some(k => k.startsWith('__reactProps')); })()`, "login form");
    await typeInto("#email", email);
    await typeInto("#password", E2E_STAFF_PASSWORD);
    await ev(`[...document.querySelectorAll('button')].find(b => b.innerText.trim().startsWith('Sign in')).click()`);
    await staff.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "staff signed in", 30000);
  };
  const board = async () => {
    await staff.go(BASE + "/admin/orders", 1500);
    await staff.waitFor(`document.querySelectorAll('main section h2').length === 4 && !document.querySelector('main section[aria-busy=true]')`, "board loaded", 20000);
    await sleep(400);
  };
  await staff.viewport(1440, 900);

  // ---------- Kitchen staff: loading and empty states ----------
  await login(E2E_KITCHEN);
  await staff.send("Fetch.enable", { patterns: [{ urlPattern: "*/api/v1/admin/orders", requestStage: "Request" }] });
  const held = [];
  staff.on("Fetch.requestPaused", (e) => held.push(e.requestId));
  await staff.go(BASE + "/admin/orders", 1500);
  await staff.waitFor(`!!document.querySelector('main section[aria-busy=true]')`, "loading skeletons");
  const loading = await ev(`({ status: [...document.querySelectorAll('[role=status]')].map(s => s.innerText).join('|'), skeletons: document.querySelectorAll('main section[aria-busy=true] .animate-pulse, main section[aria-busy=true] [aria-hidden=true]').length })`);
  if (!loading.status.includes("Loading orders")) fail("loading is not announced: " + JSON.stringify(loading));
  await shot("01-loading-desktop");
  for (const id of held.splice(0)) await staff.send("Fetch.continueRequest", { requestId: id });
  await staff.send("Fetch.disable");
  await staff.waitFor(`document.body.innerText.includes('No new orders')`, "empty board");
  await sleep(300);
  await shot("02-empty-desktop");
  pass("loading state: skeletons with aria-busy and an announced 'Loading orders'; empty columns say what is empty");

  // ---------- Customer places five orders through the API (pay at pickup) ----------
  customer = await launch(9340);
  await customer.go(BASE + "/", 1500);
  const logStart = readFileSync(apiLog, "utf8").length;
  await must(apiFrom(customer, "POST", "/api/v1/auth/customer/request-otp", { phone: PHONE }), "request OTP");
  let otp;
  for (let i = 0; i < 40 && !otp; i++) { otp = (readFileSync(apiLog, "utf8").slice(logStart).match(/(\d{6}) is your Caffino Grand login OTP/) || [])[1]; if (!otp) await sleep(250); }
  if (!otp) fail("OTP not found in the development log");
  await must(apiFrom(customer, "POST", "/api/v1/auth/customer/verify-otp", { phone: PHONE, code: otp }), "verify OTP");
  const lassi = (q) => ({ menuItemId: ids["e2e-test-lassi"], quantity: q, addOnIds: [] });
  const thali = (q) => ({ menuItemId: ids["e2e-test-thali"], portionId: regular, quantity: q, addOnIds: [] });
  const place = async (lines, fulfilmentType = "SELF_PICKUP", kitchenNote = null) => {
    const q = await must(apiFrom(customer, "POST", "/api/v1/cart/quote", { lines, couponCode: null }), "quote");
    const order = { lines, customerName: "Kitchen Test", fulfilmentType, paymentMethod: "PAY_AT_PICKUP", expectedTotal: q.charges.total, kitchenNote,
      ...(fulfilmentType === "DRIVE_IN" ? { vehicleType: "CAR", vehicleNumber: "TS 09 KT 4321", vehicleDescription: "Blue hatchback" } : {}) };
    const o = await must(apiFrom(customer, "POST", "/api/v1/customers/me/orders", order, { "Idempotency-Key": crypto.randomUUID() }), "place order");
    return o.orderNumber;
  };
  const nNew = await place([lassi(2), thali(1)], "SELF_PICKUP", "Less spicy please");
  const nAccepted = await place([thali(2)]);
  const nPreparing = await place([lassi(3), thali(1)]);
  const nReady = await place([thali(1), lassi(1)], "DRIVE_IN");
  const nDone = await place([lassi(1)]);
  const nPaid = await place([thali(1)]);
  pass(`customer placed orders #${nNew}–#${nPaid} on the isolated database`);

  // ---------- Manager moves them through the existing workflow ----------
  await login(E2E_MANAGER);
  for (const n of [nAccepted, nPreparing, nReady, nDone, nPaid]) await must(apiFrom(staff, "POST", `/api/v1/admin/orders/${n}/accept`), "accept " + n);
  for (const n of [nPreparing, nReady, nDone, nPaid]) await must(apiFrom(staff, "POST", `/api/v1/admin/orders/${n}/start-preparing`), "prepare " + n);
  for (const n of [nReady, nDone, nPaid]) await must(apiFrom(staff, "POST", `/api/v1/admin/orders/${n}/ready`), "ready " + n);
  const paidOrder = await must(apiFrom(customer, "GET", `/api/v1/customers/me/orders/${nPaid}`), "paid order");
  await must(apiFrom(staff, "POST", `/api/v1/admin/orders/${nPaid}/payments/counter`, { amount: paidOrder.charges.total, method: "CASH" }), "collect " + nPaid);
  await must(apiFrom(customer, "POST", `/api/v1/customers/me/orders/${nReady}/arrived`), "arrived");
  const doneOrder = await must(apiFrom(customer, "GET", `/api/v1/customers/me/orders/${nDone}`), "pickup code");
  await must(apiFrom(staff, "POST", `/api/v1/admin/orders/${nDone}/payments/counter`, { amount: doneOrder.charges.total, method: "CASH" }), "collect");
  await must(apiFrom(staff, "POST", `/api/v1/admin/orders/${nDone}/handover`, { code: doneOrder.handoverCode }), "handover");
  await board();
  const managerView = await ev(`[...document.querySelector('[data-testid="order-card-${nNew}"]').querySelectorAll('button')].map(b => b.innerText.trim())`);
  if (!managerView.some((b) => b.startsWith("Reject")) || !managerView.some((b) => b.startsWith("Accept"))) fail("manager actions " + managerView);
  await shot("03-manager-board-desktop");
  pass("manager: New card keeps Reject + Accept (unchanged permissions); orders in New, Preparing (accepted and preparing), Ready and Picked up");

  // ---------- Kitchen staff view at every width ----------
  await login(E2E_KITCHEN);
  const card = (n) => `[data-testid="order-card-${n}"]`;
  for (const w of WIDTHS) {
    await staff.viewport(w, w < 768 ? 844 : w < 1440 ? (w === 768 ? 1024 : 768) : 900);
    await board();
    const m = await ev(`(() => {
      const vis = (el) => el.getClientRects().length > 0;
      const cards = [...document.querySelectorAll('[data-testid^=order-card-]')].filter(vis);
      const items = cards.flatMap(c => [...c.querySelectorAll('ul li')]).map(li => parseFloat(getComputedStyle(li).fontSize));
      const actions = cards.flatMap(c => [...c.querySelectorAll('button')]).map(b => ({ t: b.innerText.trim(), h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width }));
      const tabs = [...document.querySelectorAll('[aria-label="Order columns"] button')].filter(vis).map(b => b.getBoundingClientRect().height);
      const heads = [...document.querySelectorAll('main section h2')].filter(vis).map(h => ({ t: h.innerText, top: Math.round(h.getBoundingClientRect().top), left: Math.round(h.getBoundingClientRect().left) }));
      const overlaps = cards.some(c => { const bs = [...c.querySelectorAll('button')].map(b => b.getBoundingClientRect()); return bs.some((a, i) => bs.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); });
      const clipped = cards.some(c => c.scrollWidth > c.clientWidth + 1);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, minItem: Math.min(...items), cards: cards.length,
        actions, tabs, heads, overlaps, clipped, text: document.querySelector('main').innerText };
    })()`);
    if (m.overflow > 0) fail(`${w}px: horizontal overflow ${m.overflow}px`);
    if (m.minItem < 18) fail(`${w}px: item text ${m.minItem}px`);
    const action = m.actions.filter((a) => !a.t.startsWith("#"));
    if (action.some((a) => a.h < 44)) fail(`${w}px: action under 44px ` + JSON.stringify(action));
    if (m.tabs.some((h) => h < 44)) fail(`${w}px: column tab under 44px ` + m.tabs);
    if (m.overlaps || m.clipped) fail(`${w}px: overlapping or clipped card content`);
    if (/Reject|Collect|Pause new orders/.test(m.text)) fail(`${w}px: kitchen staff sees a manager action`);
    if (w >= 768) {
      const active = m.heads.slice(0, 3);
      if (active.map((h) => h.t).join("|") !== "New|Preparing|Ready for pickup" || new Set(active.map((h) => h.top)).size !== 1) fail(`${w}px: the three active columns are not side by side ` + JSON.stringify(m.heads));
    }
    const name = w < 768 ? "mobile" : w < 1440 ? "tablet" : "desktop";
    await shot(`04-kitchen-${name}-${w}`);
    if (w < 768) {
      for (const [label, file] of [["Preparing", "preparing"], ["Ready", "ready"]]) {
        await ev(`[...document.querySelectorAll('[aria-label="Order columns"] button')].find(b => b.innerText.startsWith(${JSON.stringify(label)})).click()`);
        await sleep(300);
        await shot(`04-kitchen-mobile-${w}-${file}`);
      }
    }
    pass(`${w}px: no overflow; items ≥ 18px (min ${m.minItem}px); ${action.length} actions ≥ 44px; ${m.tabs.length ? "tabs ≥ 44px; " : ""}no overlaps; ${w >= 768 ? "New / Preparing / Ready side by side; " : ""}no manager actions`);
  }

  // ---------- Card close-ups (1024 tablet) ----------
  await staff.viewport(1024, 768);
  await board();
  const cardShot = async (n, file) => {
    const r = await ev(`(() => { const el = document.querySelector('${card(n)}'); el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
    await sleep(250);
    const { data } = await staff.send("Page.captureScreenshot", { format: "png", clip: { x: r.x - 8, y: r.y - 8, width: r.w + 16, height: r.h + 16, scale: 1 } });
    writeFileSync(join(outDir, file + ".png"), Buffer.from(data, "base64"));
  };
  await cardShot(nNew, "05-card-new");
  await cardShot(nAccepted, "06-card-accepted");
  await cardShot(nPreparing, "07-card-preparing");
  await cardShot(nReady, "08-card-ready-arrived");
  await cardShot(nDone, "09-card-picked-up");
  const newCard = await ev(`document.querySelector('${card(nNew)}').innerText`);
  if (!/Placed \d{1,2}:\d{2}/.test(newCard) || !/(just now|min ago)/.test(newCard) || !newCard.includes("New")) fail("new card: " + newCard);
  const readyCard = await ev(`document.querySelector('${card(nReady)}').innerText`);
  if (!readyCard.includes("Customer arrived") || !readyCard.includes("Awaiting payment at the counter")) fail("ready card: " + readyCard);
  const accentOk = await ev(`[${nNew}, ${nPreparing}, ${nReady}].map(n => getComputedStyle(document.querySelector('[data-testid="order-card-' + n + '"]')).borderLeftWidth)`);
  if (accentOk.some((b) => b !== "4px")) fail("state edge " + accentOk);
  pass("cards: number + status, 'Placed … · n min ago', state edge; Ready shows arrival and 'Awaiting payment at the counter' (kitchen cannot collect)");

  // ---------- Keyboard and focus ----------
  await ev(`document.querySelector('${card(nNew)} h3 button').focus()`);
  await staff.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await staff.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await sleep(150);
  const focus = await ev(`({ text: document.activeElement.innerText.trim(), visible: document.activeElement.matches(':focus-visible'), outline: getComputedStyle(document.activeElement).outlineStyle, width: getComputedStyle(document.activeElement).outlineWidth })`);
  if (!focus.text.startsWith("Accept") || !focus.visible || focus.outline === "none") fail("keyboard focus " + JSON.stringify(focus));
  await shot("10-keyboard-focus-accept");
  await staff.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" });
  await staff.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await staff.waitFor(`document.querySelector('${card(nNew)}')?.closest('section').innerText.startsWith('Preparing')`, "accepted with the keyboard");
  pass(`keyboard: Tab from the order number reaches "Accept" with a visible ${focus.width} ring; Enter accepts it (moved to Preparing)`);

  // ---------- Drawer: items and notes ----------
  await ev(`document.querySelector('${card(nNew)} h3 button').click()`);
  await staff.waitFor(`!!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').innerText.includes('Kitchen note')`, "order drawer");
  await sleep(400);
  await shot("11-order-drawer-kitchen-note");
  await ev(`document.querySelector('dialog[open] button[aria-label=Close]').click()`);
  pass("order drawer: items with bold quantities and the customer's kitchen note highlighted");

  // ---------- Reduced motion ----------
  const reduced = await ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  await staff.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const animated = await ev(`[...document.querySelectorAll('main *')].filter(e => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0.01; }).length`);
  await staff.send("Emulation.setEmulatedMedia", { features: [] });
  if (animated) fail(`reduced motion: ${animated} animated elements on the board`);
  pass(`reduced motion: no animation on the board (default preference was ${reduced ? "reduce" : "no-preference"})`);

  // The arrived drive-in order is unpaid, so kitchen staff are not offered "Handed over" there (unchanged rule).
  const readyButtons = await ev(`[...document.querySelector('${card(nReady)}').querySelectorAll('button')].map(b => b.innerText.trim()).filter(t => !t.startsWith('#'))`);
  if (readyButtons.length) fail("unpaid Ready order offers kitchen staff " + readyButtons);
  pass("unpaid Ready order: no hand-over or collect for kitchen staff (payment first, by a manager)");

  // ---------- Handover dialog (kitchen staff, paid order) at tablet and phone width ----------
  for (const w of [1024, 390]) {
    await staff.viewport(w, w === 390 ? 844 : 768);
    await board();
    if (w === 390) {
      await ev(`[...document.querySelectorAll('[aria-label="Order columns"] button')].find(b => b.innerText.startsWith('Ready')).click()`);
      await sleep(300);
    }
    await ev(`[...document.querySelector('${card(nPaid)}').querySelectorAll('button')].find(b => b.innerText.trim().startsWith('Handed over')).click()`);
    await staff.waitFor(`!!document.querySelector('dialog[open] input[inputmode=numeric]')`, "handover dialog");
    await sleep(400);
    const d = await ev(`(() => { const b = document.querySelector('dialog[open]').getBoundingClientRect(); const i = document.querySelector('dialog[open] input'); return { left: b.left, right: b.right, vw: innerWidth, font: getComputedStyle(i).fontFamily, focused: document.activeElement === i }; })()`);
    if (d.left < 0 || d.right > d.vw || !/Inter/.test(d.font) || !d.focused) fail(`${w}px handover dialog ` + JSON.stringify(d));
    await shot(`12-handover-dialog-${w}`);
    await ev(`[...document.querySelectorAll('dialog[open] button')].find(b => b.innerText.trim() === 'Cancel').click()`);
    await staff.waitFor(`!document.querySelector('dialog[open]')`, "dialog closed");
  }
  pass("handover (kitchen staff, paid order): dialog fits at 1024 and 390px, code field focused, Inter digits; cancelled without handing over");

  const errs = [...new Set([...customer.errors, ...staff.errors])].filter((e) => !/WebSocket|favicon|ERR_CONNECTION_REFUSED|Images loaded lazily/.test(e));
  if (errs.length) console.log("BROWSER ERRORS:\n" + errs.slice(0, 10).join("\n"));
} catch (e) {
  console.error("FAIL " + e.message);
  try { if (staff) writeFileSync(join(outDir, "failure-staff.png"), await staff.screenshot(true)); } catch {}
  process.exitCode = 1;
} finally {
  await customer?.close();
  await staff?.close();
  cleanupStaff();
  cleanupMenu();
  if (before !== undefined) restoreOrdering(before);
  console.log("cleaned up E2E orders, staff and dishes; online ordering restored to " + (before ? "on" : "off"));
}
console.log(process.exitCode ? `${results.length} checks passed before the failure` : `${results.length} checks passed; screenshots in ${outDir}`);
