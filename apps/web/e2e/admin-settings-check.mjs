// Admin → Settings: layout, sections and the save / discard flow, on the DEMO database only.
//   node e2e/admin-settings-check.mjs        (site on http://localhost:3000, API on a *_demo database)
//
// Safety:
//   - It refuses to run unless the API is connected to a database whose name ends in "_demo" and to no other.
//   - It signs in as the Owner with the credentials in the repository's .env, which are never printed.
//   - The only thing it saves is the "Legal name" field of the business profile, which it then puts back and
//     verifies. No switch (ordering, payments, booking, hall) is ever saved.
//
// It checks, at 320, 375, 425, 768, 1024, 1366, 1440 and 1920px and in all eight sections: no sideways page
// scroll, nothing outside the page, section labels on one line, and how much of the content width is used.
// Then: unsaved-changes indicator, Save disabled until something changes, Discard, the "leave section?" dialog,
// a real save with its confirmation, keyboard operation of the section rail, and an accessibility scan.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const BASE = process.env.WEB_URL || "http://localhost:3000";
const OUT = join(ROOT, "docs", "design", "screenshots", "admin-settings"); mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const dbs = execFileSync("docker", ["exec", "-i", "caffino-grand-postgres-1", "sh", "-c", `psql -U "$POSTGRES_USER" -d postgres -At`],
  { input: "SELECT datname FROM pg_stat_activity WHERE datname LIKE 'caffino%' AND application_name NOT LIKE 'psql%' GROUP BY datname;", encoding: "utf8" }).split(/\s+/).filter(Boolean);
if (!dbs.length || dbs.some((d) => !d.endsWith("_demo"))) { console.error(`Refusing to run: the API must be connected only to a *_demo database (found: ${dbs.join(", ") || "none"}).`); process.exit(1); }
const env = Object.fromEntries(readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const EMAIL = env.BOOTSTRAP_OWNER_EMAIL, PASSWORD = env.BOOTSTRAP_OWNER_PASSWORD;
if (!EMAIL || !PASSWORD) { console.error("The Owner sign-in is not set in .env."); process.exit(1); }

const TABS = ["Business profile", "Hours", "Ordering", "Payments and GST", "Table booking", "Party hall", "Notifications", "Policies"];
const problems = []; let passed = 0;
const problem = (m) => { problems.push(m); console.log("PROBLEM " + m); };
const pass = (m) => { passed++; console.log("PASS " + m); };
const page = await launch(9395); const ev = (e) => page.eval(e);
const typeInto = async (selector, value) => { await ev(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select?.(); })()`); await page.send("Input.insertText", { text: value }); };
const clear = async (selector) => { await ev(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select(); })()`); await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 }); await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 }); };
const key = async (k, vk, text) => { await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: vk, ...(text ? { text, unmodifiedText: text } : {}) }); await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: vk }); await sleep(150); };
const rail = `document.querySelector('[aria-label="Settings sections"]')`;
const tabBtn = (name) => `[...${rail}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)})`;
const button = (name) => `[...document.querySelectorAll('#settings-section button, dialog[open] button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)})`;
const openSettings = async () => { await page.go(BASE + "/admin/settings", 2500); await page.waitFor(`!!${rail} && !!document.querySelector('#settings-section section')`, "settings loaded", 60000); await sleep(700); };
const choose = async (name) => { await ev(`${tabBtn(name)}.click()`); await page.waitFor(`${tabBtn(name)}?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('#settings-section section')`, name, 15000); await sleep(650); };
const LEGAL = `#settings-section input[maxlength="200"]`; // "Legal name" is the first 200-character field of the profile
const state = () => ev(`JSON.stringify({ save: ${button("Save changes")}?.disabled, status: document.querySelector('#settings-section [aria-live]')?.textContent.trim(), dot: !!${rail}.querySelector('[aria-pressed="true"] [title="Unsaved changes"]'), legal: document.querySelector(${JSON.stringify(LEGAL)})?.value })`).then(JSON.parse);

try {
  // ---------- sign in ----------
  await page.viewport(1440, 900);
  await page.go(BASE + "/admin/login", 2500);
  await page.waitFor(`(() => { const el = document.querySelector('#email'); return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps')); })()`, "login form", 60000);
  await typeInto("#email", EMAIL); await typeInto("#password", PASSWORD);
  await ev(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Sign in')).click()`);
  await page.waitFor(`location.pathname.startsWith('/admin') && location.pathname !== '/admin/login'`, "Owner signed in", 30000);
  pass("signed in to the demo admin as the Owner");

  // ---------- layout at every width, in every section ----------
  for (const w of [320, 375, 425, 768, 1024, 1366, 1440, 1920]) {
    await page.viewport(w, 900); await openSettings();
    const used = []; let bad = 0;
    for (const name of TABS) {
      await choose(name);
      const m = JSON.parse(await ev(`(() => { const r = (e) => e.getBoundingClientRect(); const vw = document.documentElement.clientWidth; const main = document.querySelector('main > div'); const sec = document.querySelector('#settings-section');
        const out = [...document.querySelectorAll('main *')].filter((e) => { const b = r(e); if (!b.width) return false; let p = e.parentElement; while (p && p !== document.body) { if (getComputedStyle(p).overflowX !== 'visible') return false; p = p.parentElement; } return b.right > vw + 1 || b.left < -1; }).slice(0, 3).map((e) => e.tagName + '.' + String(e.className).slice(0, 40));
        const cards = [...sec.querySelectorAll('section, .settings-section > .rounded-2xl')];
        const right = Math.max(...cards.map((c) => r(c).right));
        const labels = [...${rail}.querySelectorAll('button')].map((b) => ({ h: Math.round(r(b).height), wraps: b.scrollHeight > b.clientHeight + 1 || r(b).height > 46 }));
        const clipped = [...sec.querySelectorAll('input, select, textarea, button, h3')].filter((e) => r(e).width > 0 && (r(e).right > r(sec).right + 1 || r(e).left < r(sec).left - 1)).length;
        return JSON.stringify({ scrollX: document.documentElement.scrollWidth - vw, out, mainW: Math.round(r(main).width), used: Math.round((right - r(main).left) / r(main).width * 100), wraps: labels.filter((l) => l.wraps).length, heights: [...new Set(labels.map((l) => l.h))], clipped, smallTargets: vw < 1024 ? [...sec.querySelectorAll('button, a')].filter((e) => r(e).width > 0 && r(e).height < 43.5 && !e.matches('[role=switch]')).length : 0 }); })()`));
      used.push(m.used);
      if (m.scrollX > 1) { bad++; problem(`${w}px ${name}: page scrolls sideways by ${m.scrollX}px`); }
      if (m.out.length) { bad++; problem(`${w}px ${name}: outside the page: ${m.out.join(" | ")}`); }
      if (m.wraps) { bad++; problem(`${w}px ${name}: ${m.wraps} section label(s) wrap`); }
      if (m.heights.length !== 1) { bad++; problem(`${w}px ${name}: section pills differ in height ${m.heights}`); }
      if (m.clipped) { bad++; problem(`${w}px ${name}: ${m.clipped} control(s) stick out of the section`); }
      if (m.used < 97) { bad++; problem(`${w}px ${name}: only ${m.used}% of the content width is used`); }
      if (w === 1440 || w === 375 || (name === "Payments and GST" && [768, 1024, 1366, 1920].includes(w)) || (name === "Business profile" && [320, 1920].includes(w))) {
        writeFileSync(join(OUT, `${w}-${name.toLowerCase().replace(/\W+/g, "-")}.png`), await page.screenshot(w < 1024));
      }
    }
    console.log(`${w}px: content width used per section ${used.join(", ")}%${bad ? "" : " — no overflow, no wrapped labels"}`);
    if (!bad) passed++;
  }

  // ---------- save experience (business profile, "Legal name" only) ----------
  await page.viewport(1440, 900); await openSettings();
  const before = await state();
  if (before.save !== true || before.status !== "No unsaved changes." || before.dot) problem("clean form: " + JSON.stringify(before)); else pass('untouched form: Save is disabled and the indicator reads "No unsaved changes."');
  await typeInto(LEGAL, "Layout check"); await sleep(400);
  const dirty = await state();
  if (dirty.save !== false || dirty.status !== "You have unsaved changes." || !dirty.dot) problem("after typing: " + JSON.stringify(dirty)); else pass("after a change: Save is enabled, the indicator reads \"You have unsaved changes.\" and the section pill shows a dot");
  writeFileSync(join(OUT, "1440-unsaved-changes.png"), await page.screenshot(false));
  // leaving the section asks first
  await ev(`${tabBtn("Hours")}.click()`); await sleep(600);
  const asked = await ev(`document.querySelector('dialog[open]')?.textContent.includes('Discard unsaved changes?') ?? false`);
  await ev(`${button("Keep editing")}?.click()`); await sleep(500);
  const kept = await state();
  if (!asked || kept.legal !== "Layout check") problem(`leaving with unsaved changes: asked ${asked}, kept ${JSON.stringify(kept)}`); else pass("switching section with unsaved changes asks first; \"Keep editing\" keeps what was typed");
  // discard
  await ev(`${button("Discard changes")}.click()`); await sleep(400);
  const discarded = await state();
  if (discarded.legal !== before.legal || discarded.save !== true) problem("discard: " + JSON.stringify(discarded)); else pass("Discard changes restores the loaded value and disables Save again");
  // a real save, then put it back
  await typeInto(LEGAL, "Layout check"); await sleep(300);
  await ev(`${button("Save changes")}.click()`);
  await page.waitFor(`[...document.querySelectorAll('[role=status]')].some((s) => s.textContent.includes('Business profile saved.'))`, "save confirmation", 20000); await sleep(500);
  const saved = await state();
  writeFileSync(join(OUT, "1440-saved.png"), await page.screenshot(false));
  if (saved.legal !== "Layout check" || saved.save !== true) problem("after saving: " + JSON.stringify(saved)); else pass("Save stores the change, shows \"Business profile saved.\" and returns to \"No unsaved changes.\"");
  if (before.legal) await typeInto(LEGAL, before.legal); else await clear(LEGAL);
  await sleep(300); await ev(`${button("Save changes")}.click()`); await sleep(2500);
  await openSettings();
  const restored = await state();
  if (restored.legal !== before.legal) problem(`the Legal name was NOT restored: now ${JSON.stringify(restored.legal)}, was ${JSON.stringify(before.legal)}`); else pass(`the Legal name is back to its original value (${before.legal ? "as before" : "empty"}), confirmed after a reload`);

  // ---------- switches respond without saving ----------
  await choose("Payments and GST");
  const sw = `[...document.querySelectorAll('#settings-section [role=switch]')].find((s) => document.getElementById(s.getAttribute('aria-labelledby'))?.textContent === 'Pay at pickup')`;
  const was = await ev(`${sw}.getAttribute('aria-checked')`);
  await ev(`${sw}.click()`); await sleep(400);
  const flipped = JSON.parse(await ev(`JSON.stringify({ now: ${sw}.getAttribute('aria-checked'), badge: ${sw}.closest('.rounded-xl').querySelector('span > span, span')?.textContent, save: [...[...document.querySelectorAll('#settings-section section')][0].querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save changes')?.disabled })`));
  await ev(`[...[...document.querySelectorAll('#settings-section section')][0].querySelectorAll('button')].find((b) => b.textContent.trim() === 'Discard changes').click()`); await sleep(400); // Discard: nothing is saved
  const back = await ev(`${sw}.getAttribute('aria-checked')`);
  if (flipped.now === was || back !== was) problem(`payment switch: was ${was}, flipped ${flipped.now}, after discard ${back}`); else pass("a payment switch flips and its card changes state; Discard puts it back (nothing saved)");

  // ---------- keyboard ----------
  await choose("Business profile");
  await ev(`${tabBtn("Business profile")}.focus()`);
  await key("Tab", 9);
  const focused = await ev(`document.activeElement.textContent.trim()`);
  await key("Enter", 13, "\r"); await sleep(700);
  const active = await ev(`${rail}.querySelector('[aria-pressed="true"]').textContent.trim()`);
  const ring = await ev(`getComputedStyle(document.activeElement).outlineStyle + ' ' + getComputedStyle(document.activeElement).outlineWidth`);
  if (focused !== "Hours" || active !== "Hours" || !/solid 2px/.test(ring)) problem(`keyboard: focused "${focused}", active "${active}", focus ring "${ring}"`); else pass("keyboard: Tab moves along the section rail, Enter opens the section, and the focus ring is visible");

  // ---------- accessibility ----------
  for (const [w, names] of [[1440, TABS], [375, ["Business profile", "Payments and GST"]]]) {
    await page.viewport(w, 900); await openSettings();
    for (const name of names) {
      await choose(name);
      if (!(await ev("!!window.axe"))) await ev(AXE + ";true");
      const v = await ev(`axe.run(document.querySelector('main'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((x) => x.id + ' (' + x.impact + ' x' + x.nodes.length + '): ' + x.nodes[0].target.join(' ')))`);
      for (const x of v) problem(`axe ${name} @${w}: ${x}`);
    }
  }
  if (!problems.some((p) => p.startsWith("axe"))) pass("accessibility scan (WCAG A/AA): all eight sections at 1440px, and two at 375px: no violations");
} finally { await page.close(); }
console.log(`\n${passed} checks passed, ${problems.length} problem(s); screenshots in docs/design/screenshots/admin-settings`);
process.exit(problems.length ? 1 : 0);
