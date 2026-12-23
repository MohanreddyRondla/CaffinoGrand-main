// Admin → Menu → Add / Edit menu item drawer: one scrolling region, fixed header and footer.
//   node e2e/admin-drawer-check.mjs        (site on :3000, API on a *_demo database)
//
// Safety: refuses to run unless the API is connected only to a *_demo database; signs in as the Owner with the
// credentials in .env (never printed). It opens the drawer, types and adds rows, and closes it WITHOUT saving:
// nothing in the menu is created or changed.
//
// At 1366×768, 1920×1080, 1280×720, 1093×614 (1366×768 at 125% zoom), 1708×960 (at 80% zoom) and a 375px phone,
// for both Add and Edit, with a long description and many portions and add-ons, it checks that:
//   - exactly one element in the drawer scrolls (the body), and the drawer itself cannot be scrolled;
//   - the header stays at the top and the footer at the bottom while the body scrolls to its end;
//   - nothing blank appears: the body's last content ends where the body ends, the footer touches the bottom;
//   - the page behind does not scroll (wheel over the drawer, at both ends of the body);
//   - Cancel is left of Save item, both visible; Escape closes it and focus returns to the button that opened it.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const BASE = process.env.WEB_URL || "http://localhost:3000";
const OUT = join(ROOT, "docs", "design", "screenshots", "admin-menu-drawer"); mkdirSync(OUT, { recursive: true });
const dbs = execFileSync("docker", ["exec", "-i", "caffino-grand-postgres-1", "sh", "-c", `psql -U "$POSTGRES_USER" -d postgres -At`],
  { input: "SELECT datname FROM pg_stat_activity WHERE datname LIKE 'caffino%' AND application_name NOT LIKE 'psql%' GROUP BY datname;", encoding: "utf8" }).split(/\s+/).filter(Boolean);
if (!dbs.length || dbs.some((d) => !d.endsWith("_demo"))) { console.error(`Refusing to run: the API must be connected only to a *_demo database (found: ${dbs.join(", ") || "none"}).`); process.exit(1); }
const env = Object.fromEntries(readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const tag = process.argv[2] ? process.argv[2] + "-" : "";

const problems = []; const problem = (m) => { problems.push(m); console.log("  PROBLEM " + m); };
const page = await launch(9417); const ev = (e) => page.eval(e);
const type = async (sel, value) => { await ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.select?.(); })()`); await page.send("Input.insertText", { text: value }); };
const D = `document.querySelector('dialog[open]')`;
const BODY = `[...${D}.querySelectorAll('*')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.querySelector('form, [aria-busy]'))`;
const measure = () => ev(`(() => { const d = ${D}; const r = (e) => e.getBoundingClientRect(); const R = Math.round;
  const scrollers = [d, ...d.querySelectorAll('*')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1 && !e.matches('textarea'));
  const body = ${BODY}; const head = d.querySelector('h2').parentElement; const foot = [...d.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save item')?.parentElement;
  const cancel = [...d.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancel'); const save = [...d.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save item');
  const last = body && body.lastElementChild ? r(body.lastElementChild).bottom : 0;
  return JSON.stringify({ scrollers: scrollers.map((e) => e === d ? 'DIALOG' : e === body ? 'body' : e.tagName + '.' + String(e.className).slice(0, 40)),
    dialog: { sh: d.scrollHeight, ch: d.clientHeight, top: R(r(d).top), bottom: R(innerHeight - r(d).bottom), overflow: getComputedStyle(d).overflowY, scrollTop: d.scrollTop },
    body: body ? { sh: body.scrollHeight, ch: body.clientHeight, top: R(body.scrollTop), max: body.scrollHeight - body.clientHeight, gapBelowContent: R(r(body).bottom - last), overscroll: getComputedStyle(body).overscrollBehaviorY, sw: body.scrollWidth, cw: body.clientWidth, cut: [...body.querySelectorAll('input, textarea, button, select, li, fieldset')].filter((e) => r(e).width > 0 && getComputedStyle(e).opacity !== '0' && (r(e).right > r(body).right + 1 || r(e).left < r(body).left - 1)).length } : null,
    headTop: R(r(head).top), footBottom: foot ? R(innerHeight - r(foot).bottom) : null, footTop: foot ? R(r(foot).top) : null, bodyBottom: body ? R(r(body).bottom) : null,
    buttons: cancel && save ? { cancelLeft: r(cancel).left < r(save).left, visible: r(cancel).bottom <= innerHeight + 1 && r(save).bottom <= innerHeight + 1 && r(save).right <= innerWidth + 1 } : null,
    page: { scrollY: R(scrollY), html: getComputedStyle(document.documentElement).overflowY }, vw: innerWidth, vh: innerHeight }); })()`).then(JSON.parse);

async function exercise(label, w) {
  // Make it long: a long description, then several portions and add-ons (not saved).
  try { await page.waitFor(`!!${D} && !!${D}.querySelector('form')`, label + " form", 30000); }
  catch (e) { console.log("  drawer at timeout: " + (await ev(`(document.querySelector('dialog[open]')?.innerText ?? 'NO OPEN DIALOG').replace(/\\s+/g, ' ').slice(0, 300)`)) + " | dialogs: " + (await ev(`document.querySelectorAll('dialog').length`))); throw e; }
  await sleep(500);
  const long = "A slow-cooked house speciality with layered spices, finished to order. ".repeat(6);
  const areas = await ev(`${D}.querySelectorAll('textarea').length`);
  for (let i = 0; i < areas; i++) await ev(`(() => { const t = ${D}.querySelectorAll('textarea')[${i}]; const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, ${JSON.stringify(long)}.slice(0, t.maxLength > 0 ? t.maxLength : 400)); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  for (let i = 0; i < 5; i++) for (const name of ["Add portion", "Add add-on"]) { await ev(`[...${D}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)})?.click()`); await sleep(120); }
  await sleep(500);
  const top = await measure();
  await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: w - 200, y: 400, deltaX: 0, deltaY: -600 }); await sleep(500);   // wheel up at the very top
  const afterUp = await measure();
  await ev(`(() => { const b = ${BODY}; b.scrollTop = b.scrollHeight; })()`); await sleep(400);
  await ev(`${D}.scrollTop = 400`); await sleep(200);                                                                               // the drawer itself must not scroll
  for (let i = 0; i < 3; i++) { await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: w - 200, y: 400, deltaX: 0, deltaY: 800 }); await sleep(250); } // wheel down at the very bottom
  const bottom = await measure();
  const line = `${label}: scrolls: ${bottom.scrollers.join(", ") || "none"}; body ${bottom.body?.ch}/${bottom.body?.sh}px (overscroll ${bottom.body?.overscroll}); header top ${top.headTop}→${bottom.headTop}; footer gap ${top.footBottom}→${bottom.footBottom}; drawer scrollTop ${bottom.dialog.scrollTop}; blank under content ${bottom.body?.gapBelowContent}px; page behind ${top.page.scrollY}->${afterUp.page.scrollY}->${bottom.page.scrollY}`;
  console.log("  " + line);
  if (bottom.scrollers.join() !== "body") problem(`${label}: scrolling elements are [${bottom.scrollers.join(", ")}], expected only the drawer body`);
  if (bottom.dialog.sh > bottom.dialog.ch + 1 || bottom.dialog.scrollTop !== 0) problem(`${label}: the drawer itself scrolls (${bottom.dialog.sh} > ${bottom.dialog.ch}, scrollTop ${bottom.dialog.scrollTop})`);
  if (top.headTop !== 0 || bottom.headTop !== 0) problem(`${label}: the header moved (${top.headTop} → ${bottom.headTop})`);
  if (top.footBottom !== 0 || bottom.footBottom !== 0) problem(`${label}: the footer is not at the bottom (${top.footBottom} → ${bottom.footBottom})`);
  if (bottom.dialog.top !== 0 || bottom.dialog.bottom !== 0) problem(`${label}: the drawer does not fill the height (top ${bottom.dialog.top}, bottom ${bottom.dialog.bottom})`);
  if (!bottom.body || bottom.body.top < bottom.body.max - 1) problem(`${label}: the body did not reach its end`);
  if (bottom.body && Math.abs(bottom.body.gapBelowContent) > 32) problem(`${label}: ${bottom.body.gapBelowContent}px of blank space under the content`);
  if (bottom.bodyBottom !== bottom.footTop) problem(`${label}: gap between the body and the footer (${bottom.bodyBottom} vs ${bottom.footTop})`);
  // The page behind must stay exactly where it was when the drawer opened (it may already have been scrolled).
  if (afterUp.page.scrollY !== top.page.scrollY || bottom.page.scrollY !== top.page.scrollY || bottom.page.html !== "hidden") problem(`${label}: the page behind scrolled or is not locked (${top.page.scrollY} -> ${afterUp.page.scrollY} -> ${bottom.page.scrollY}, html ${bottom.page.html})`);
  if (bottom.body && (bottom.body.sw > bottom.body.cw + 1 || bottom.body.cut)) problem(`: content is wider than the drawer ( > ;  control(s) cut off)`);
  if (bottom.body?.overscroll !== "contain") problem(`${label}: scroll chaining is not contained (${bottom.body?.overscroll})`);
  if (!bottom.buttons?.cancelLeft || !bottom.buttons?.visible) problem(`${label}: Cancel / Save item: ${JSON.stringify(bottom.buttons)}`);
  return bottom;
}

try {
  await page.viewport(1366, 768);
  await page.go(BASE + "/admin/login", 2500);
  await page.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps')); })()`, "login form", 60000);
  await type("#email", env.BOOTSTRAP_OWNER_EMAIL); await type("#password", env.BOOTSTRAP_OWNER_PASSWORD);
  await ev(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Sign in')).click()`);
  await page.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "Owner signed in", 30000);

  for (const [w, h, note] of [[1366, 768, ""], [1920, 1080, ""], [1280, 720, ""], [1093, 614, " (1366×768 at 125% zoom)"], [1708, 960, " (1366×768 at 80% zoom)"], [375, 700, " (phone)"]]) {
    await page.viewport(w, h); await page.go(BASE + "/admin/menu", 3000);
    // The button must be live (React attached) and enabled before it is pressed, or the press is lost.
    await page.waitFor(`(() => { const b = [...document.querySelectorAll('main button')].find((x) => x.textContent.trim() === 'Add item'); return !!b && !b.disabled && Object.keys(b).some((k) => k.startsWith('__reactProps')); })()`, "menu page", 90000); await sleep(1200);
    console.log(`${w}×${h}${note}`);
    // ---- Add ----
    await ev(`(() => { const b = [...document.querySelectorAll('main button')].find((x) => x.textContent.trim() === 'Add item'); b.focus(); b.click(); })()`);
    await exercise("Add menu item", w);
    if ([1366, 375].includes(w)) writeFileSync(join(OUT, `${tag}${w}-add-scrolled-to-end.png`), await page.screenshot(false));
    // keyboard: Tab stays inside the drawer; Escape closes; focus returns to "Add item"
    await ev(`${D}.querySelector('input')?.focus()`);
    for (let i = 0; i < 6; i++) { await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); }
    const inside = await ev(`${D}.contains(document.activeElement)`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(700);
    const closed = JSON.parse(await ev(`JSON.stringify({ open: !!document.querySelector('dialog[open]'), focus: document.activeElement?.textContent.trim().slice(0, 20), html: document.documentElement.style.overflow })`));
    if (!inside || closed.open || closed.focus !== "Add item" || closed.html) problem(`keyboard at ${w}px: focus stayed inside ${inside}, still open ${closed.open}, focus on "${closed.focus}", page lock "${closed.html}"`);
    else console.log("  keyboard: Tab stays inside the drawer; Escape closes it, focus returns to Add item, the page is unlocked");
    // ---- Edit ----
    const opened = await ev(`(() => { const b = [...document.querySelectorAll('main button')].find((x) => x.textContent.trim() === 'Edit' || (x.getAttribute('aria-label') || '').startsWith('Edit ')); if (!b) return false; b.click(); return true; })()`);
    if (!opened) { problem(`${w}px: no Edit button found`); continue; }
    await page.waitFor(`!!${D} && ${D}.querySelector('h2').textContent.includes('Edit menu item') && !!${D}.querySelector('form')`, "edit drawer", 30000);
    await exercise("Edit menu item", w);
    if (w === 1366) writeFileSync(join(OUT, `${tag}${w}-edit-scrolled-to-end.png`), await page.screenshot(false));
    await ev(`[...${D}.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancel').click()`); await sleep(600);
  }
} finally { await page.close(); }
console.log(problems.length ? `\n${problems.length} problem(s)` : "\nNo problems found.");
process.exit(problems.length ? 1 : 0);
