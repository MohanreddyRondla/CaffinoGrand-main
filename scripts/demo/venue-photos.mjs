// DEMO venue photos (dining room / table, party hall) and the three homepage hero slides, from Unsplash.
// Development and demonstration only.
//
// These are STOCK photos. They do not show Caffino Grand's premises and must be replaced with the restaurant's
// own photography before the site goes live (see apps/web/src/lib/venue-photos.ts).
//
// Usage (from the repository root), with the key only in the environment, never in a file:
//   UNSPLASH_ACCESS_KEY=... node scripts/demo/venue-photos.mjs --list <folder>        # candidates + thumbnails into <folder>
//   UNSPLASH_ACCESS_KEY=... node scripts/demo/venue-photos.mjs table=<id> party-hall=<id>
//   UNSPLASH_ACCESS_KEY=... node scripts/demo/venue-photos.mjs hero-signature=<id> hero-cafe=<id> hero-dining=<id>
// Slots starting with "hero-" are written to apps/web/public/hero (and media-originals/hero) with their own credits.json.
// It writes a 2560px master to apps/web/media-originals/venue, a 1600px WebP to apps/web/public/venue,
// records the photographer in apps/web/public/venue/credits.json and reports the download to Unsplash.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WEB = join(ROOT, "apps", "web");
const sharp = createRequire(join(WEB, "package.json"))("sharp");
const KEY = process.env.UNSPLASH_ACCESS_KEY;
const MASTERS = join(WEB, "media-originals", "venue");
const PUBLIC = join(WEB, "public", "venue");
const CREDITS = join(PUBLIC, "credits.json");
const TERMS = {
  table: ["restaurant table setting interior", "fine dining restaurant interior"],
  "party-hall": ["banquet hall decorated", "party hall event decoration"],
  "hero-signature": ["paneer tikka", "tandoori starter indian restaurant plate"],
  "hero-cafe": ["cafe interior warm lighting cozy seating", "coffee shop interior evening"],
  "hero-dining": ["indian food spread biryani table", "indian feast thali table"],
};
const dirs = (slot) => slot.startsWith("hero-")
  ? { masters: join(WEB, "media-originals", "hero"), pub: join(WEB, "public", "hero"), file: slot.slice(5) }
  : { masters: MASTERS, pub: PUBLIC, file: slot };

if (!KEY) { console.error("Set UNSPLASH_ACCESS_KEY in the environment."); process.exit(1); }
const api = async (url) => {
  const res = await fetch(url, { headers: { Authorization: `Client-ID ${KEY}`, "Accept-Version": "v1" } });
  if (!res.ok) throw new Error(`Unsplash ${res.status}${res.status === 403 ? " (hourly limit reached: try again later)" : ""}`);
  return res.json();
};
const bytes = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer());

const listDir = process.argv.includes("--list") ? process.argv[process.argv.indexOf("--list") + 1] : null;
if (listDir) {
  mkdirSync(listDir, { recursive: true });
  const only = process.argv.find((a) => a.startsWith("--slots="))?.slice(8);
  for (const [slot, terms] of Object.entries(TERMS).filter(([s]) => !only || s.startsWith(only))) {
    let n = 0;
    for (const term of terms) {
      const r = await api(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(term)}&per_page=6&orientation=landscape&content_filter=high`);
      for (const p of r.results) {
        n++;
        writeFileSync(join(listDir, `${slot}-${String(n).padStart(2, "0")}-${p.id}.jpg`), await bytes(`${p.urls.raw}&w=480&h=360&fit=crop&q=70&fm=jpg`));
        console.log(`${slot} ${String(n).padStart(2, "0")} ${p.id}  ${p.width}x${p.height}  ${(p.alt_description ?? "").slice(0, 90)}`);
      }
    }
  }
  process.exit(0);
}

const picks = process.argv.slice(2).map((a) => a.split("=")).filter(([slot, id]) => TERMS[slot] && id);
if (picks.length === 0) { console.error("Nothing to do: pass --list <folder>, or table=<id> and/or party-hall=<id>."); process.exit(1); }
for (const [slot, id] of picks) {
  const d = dirs(slot);
  mkdirSync(d.masters, { recursive: true }); mkdirSync(d.pub, { recursive: true });
  const creditsFile = join(d.pub, "credits.json");
  const credits = existsSync(creditsFile) ? JSON.parse(readFileSync(creditsFile, "utf8")) : {};
  const p = await api(`https://api.unsplash.com/photos/${id}`);
  const master = join(d.masters, `${d.file}.jpg`);
  writeFileSync(master, await bytes(`${p.urls.raw}&w=2560&q=90&fm=jpg`));
  await sharp(master).resize({ width: 1600, height: 1200, fit: "cover", position: "attention" }).webp({ quality: 80 }).toFile(join(d.pub, `${d.file}.webp`));
  await api(p.links.download_location); // Unsplash asks for each download to be reported
  credits[d.file] = { id: p.id, photographer: p.user.name, profile: p.user.links.html, page: p.links.html, description: p.alt_description ?? null, source: "Unsplash", licence: "https://unsplash.com/license", stock: true };
  writeFileSync(creditsFile, JSON.stringify(credits, null, 2));
  console.log(`${slot}: ${p.user.name} (${p.links.html})`);
}
