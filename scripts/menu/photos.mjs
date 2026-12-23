// Photos for the official menu. photo-sources.json maps each dish slug to one licensed photo, chosen by eye:
// Unsplash (Unsplash licence) or CC0 / public-domain photos found through Openverse. They are stock photos of the
// same kind of food, not of the dish as Caffino Grand plates it, and can be replaced with the restaurant's own.
// A dish with no suitable photo is left out on purpose: the website then shows its branded placeholder.
//
//   node scripts/menu/photos.mjs           download the masters and write the web images (finished files are skipped)
//   node scripts/menu/photos.mjs --clean   also delete menu photos that belong to no dish on the official menu,
//                                          or that came from another source
// Output: apps/web/public/menu/{items,categories}/<slug>.webp, credits.json; masters in apps/web/media-originals/menu.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRows } from "./official-menu.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "..", "..", "apps", "web");
const sharp = createRequire(join(WEB, "package.json"))("sharp");
const MASTERS = join(WEB, "media-originals", "menu", "items");
const PUBLIC = join(WEB, "public", "menu");
const CREDITS = join(PUBLIC, "credits.json");
for (const d of [MASTERS, join(PUBLIC, "items"), join(PUBLIC, "categories")]) mkdirSync(d, { recursive: true });

/** The breakfast page repeats some dishes; the same dish shows the same photo. */
const BREAKFAST = "-caffino-break-fast";
/** Category pictures that should not simply be the category's first dish with a photo. */
const CATEGORY_LEAD = { "non-veg-biryani": "chicken-joint-biryani", "sandwiches-and-burgers": "club-sandwich", "hot-coffee": "cappuccino", "caffino-break-fast": "avocado-toast" };

const sources = JSON.parse(readFileSync(join(HERE, "photo-sources.json"), "utf8"));
const { categories, items } = buildRows();
const sourceOf = (slug) => sources[slug] ?? (slug.endsWith(BREAKFAST) ? sources[slug.slice(0, -BREAKFAST.length)] : undefined);
const old = existsSync(CREDITS) ? JSON.parse(readFileSync(CREDITS, "utf8")) : {};
const credits = {};
const failed = [];
const credit = ({ id, photographer, profile, page, source, licence }) => ({ id, photographer, profile, page, source, licence });

async function master(slug, photo) {
  const file = join(MASTERS, `${slug}.jpg`);
  if (existsSync(file) && old[`items/${slug}`]?.id === photo.id) return file;
  const url = photo.source === "Unsplash" ? `${photo.url}&w=2560&q=85&fm=jpg&fit=max` : photo.url;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": "menu-photo-import/1.0" } });
    if (res.ok) {
      await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize({ width: 2560, withoutEnlargement: true }).jpeg({ quality: 88 }).toFile(file);
      return file;
    }
    if (attempt === 4 || (res.status !== 429 && res.status < 500)) throw new Error(`HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, attempt * 5000));
  }
}
const web = (from, to, width, height) => sharp(from).resize({ width, height, fit: "cover", position: "attention" }).webp({ quality: 80 }).toFile(to);

if (process.argv.includes("--clean")) {
  const keep = (dir, slug) => dir === "categories"
    ? categories.some((c) => c.slug === slug)
    : items.some((i) => i.slug === slug) && sourceOf(slug) && old[`items/${slug}`]?.id === sourceOf(slug).id;
  let removed = 0;
  for (const [folder, dir] of [[PUBLIC, "items"], [PUBLIC, "categories"], [dirname(MASTERS), "items"], [dirname(MASTERS), "categories"]]) {
    if (!existsSync(join(folder, dir))) continue;
    for (const f of readdirSync(join(folder, dir))) if (!keep(dir, f.replace(/\.\w+$/, ""))) { rmSync(join(folder, dir, f)); removed++; }
  }
  console.log(`removed ${removed} files that are not part of the official menu's photos`);
}

for (const { slug } of items) {
  const photo = sourceOf(slug);
  if (!photo) continue;
  const out = join(PUBLIC, "items", `${slug}.webp`);
  try {
    const fresh = old[`items/${slug}`]?.id !== photo.id || !existsSync(out);
    if (fresh) await web(await master(slug, photo), out, 1600, 1200);
    credits[`items/${slug}`] = credit(photo);
  } catch (e) { failed.push(`${slug} (${e.message})`); }
}
for (const { slug } of categories) {
  const lead = items.find((i) => i.slug === CATEGORY_LEAD[slug] && credits[`items/${i.slug}`]) ?? items.find((i) => i.category === slug && credits[`items/${i.slug}`]);
  const out = join(PUBLIC, "categories", `${slug}.webp`);
  if (!lead) { if (existsSync(out)) rmSync(out); continue; }
  const sameAs = `items/${lead.slug}`;
  if (!existsSync(out) || old[`categories/${slug}`]?.id !== credits[sameAs].id) await web(join(PUBLIC, "items", `${lead.slug}.webp`), out, 900, 675);
  credits[`categories/${slug}`] = { ...credits[sameAs], sameAs };
}
writeFileSync(CREDITS, JSON.stringify(credits, null, 2));
const without = items.filter((i) => !credits[`items/${i.slug}`]);
console.log(`${items.length - without.length} of ${items.length} dishes have a photo; ${without.length} show the placeholder.`);
if (without.length) console.log(`Placeholder: ${without.map((i) => i.name).join(", ")}`);
if (failed.length) { console.log(`FAILED: ${failed.join(", ")}`); process.exitCode = 1; }
