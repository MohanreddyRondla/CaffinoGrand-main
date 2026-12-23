// Checks official-menu.mjs against the PDF itself: every dish name and price, in printed order, page by page.
// It uses the text coordinates in the PDF (names are the left column, prices the right one), so it does not depend
// on how a text tool happens to order the lines.
//
//   pdftotext -bbox-layout -enc UTF-8 "docs/Menu final copy 1.pdf" menu.html     (poppler 0.80 or newer)
//   node scripts/menu/verify-pdf.mjs menu.html
import { readFileSync } from "node:fs";
import { CATEGORIES } from "./official-menu.mjs";

const html = readFileSync(process.argv[2], "utf8").replace(/&amp;/g, "&").replace(/&apos;|&#39;/g, "'");
const pages = html.split(/<page /).slice(1).map((p) =>
  [...p.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)<\/word>/g)]
    .map(([, x, y, , y2, t]) => ({ x: +x, y: (+y + +y2) / 2, h: +y2 - +y, t })));

const norm = (s) => s.normalize("NFC").replace(/\s+/g, "");
const problems = []; let checked = 0;
// Names and prices expected on each page, in order (Non-Veg Starters runs over from page 2 to page 3).
const perPage = new Map();
for (const c of CATEGORIES) c.items.forEach((it, i) => {
  const page = c.name === "Non-Veg Starters" && i >= 9 ? 3 : c.page;
  if (!perPage.has(page)) perPage.set(page, []);
  perPage.get(page).push({ category: c.name, name: it[0], price: it[1], portions: it[3]?.portions ?? [], note: it[3]?.description });
});
for (const [page, want] of perPage) {
  const words = pages[page - 1];
  const isPrice = (w) => w.x > 1650 && /^(MRP|\/?\d[\d/]*)$/.test(w.t);
  // Right column, top to bottom; words on one line joined.
  const rows = (list) => { const out = []; for (const w of [...list].sort((a, b) => a.y - b.y)) { const l = out.at(-1); if (l && Math.abs(l.y - w.y) < 18) l.words.push(w); else out.push({ y: w.y, words: [w] }); } return out.map((r) => ({ y: r.y, text: r.words.sort((a, b) => a.x - b.x).map((w) => w.t).join(" ") })); };
  const prices = rows(words.filter(isPrice));
  const names = rows(words.filter((w) => !isPrice(w) && !/^\.+$/.test(w.t)));
  if (prices.length !== want.length) problems.push(`page ${page}: ${prices.length} price lines in the PDF, ${want.length} dishes in the file`);
  let from = 0;
  want.forEach((d, i) => {
    checked++;
    const target = norm(d.name);
    const at = names.findIndex((n, k) => k >= from && norm(n.text.replace(/\(on Request\).*/i, "").replace(/\d{3}$/, (m) => (page === 3 ? "" : m))) === target);
    if (at < 0) problems.push(`page ${page}: "${d.name}" not found in printed order`);
    else {
      const onReq = names.slice(at, at + 1).some((n) => /on Request/i.test(n.text)) || names.some((n) => /^\(on Request\)$/i.test(n.text) && Math.abs(n.y - names[at].y) < 30);
      if (onReq !== (d.note === "On request")) problems.push(`page ${page}: "${d.name}" on-request mismatch`);
      from = at + 1;
    }
    // Half and Full are two columns ("279" "459", joined here as 279459); "199/319" and "419 /749" are printed with a slash.
    const printed = (prices[i]?.text ?? "").replace(/\s+/g, "");
    const expected = d.price === null ? "MRP" : d.category === "Tandoori" && d.portions.length ? d.portions.map((p) => p[1]).join("")
      : d.portions.length && d.portions[0][1] !== d.portions[1][1] ? d.portions.map((p) => p[1]).join("/") : String(d.price);
    if (printed !== expected) problems.push(`page ${page}: "${d.name}" printed ${printed}, file ${expected}`);
  });
}
console.log(`${checked} dishes checked on ${perPage.size} pages.`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log("Every name and price matches the PDF.");
