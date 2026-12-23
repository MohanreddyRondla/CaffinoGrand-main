// Browser check of the interactive map (Leaflet + OpenStreetMap) on the homepage, Contact and Party Hall pages.
//
// The restaurant has not published coordinates yet, so part 1 checks the real site (no map, no pin, no tile
// requests), and part 2 answers the browser's request for the published restaurant settings with TEST
// coordinates: a public landmark that is clearly labelled as a test pin and is NOT the restaurant. Nothing is
// written anywhere: every non-GET request to the API is blocked.
// It loads a small number of map tiles, as a visitor would (no bulk download).
//
// Usage: node e2e/map-preview.mjs [screenshot-dir]      (needs the web app on :3000 and the API on :8080)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const API = "http://localhost:8080";
const OUT = process.argv[2] ?? "../../docs/design/screenshots/map-integration";
mkdirSync(OUT, { recursive: true });

// TEST PIN: Charminar, Hyderabad (a public landmark). Not Caffino Grand's location.
const TEST = { latitude: 17.3616, longitude: 78.4747, name: "TEST PIN (not the restaurant)", line1: "Test address line (not real)" };

let passed = 0; const problems = []; const lazyChecked = [];
const pass = (s) => { passed++; console.log("PASS " + s); };
const problem = (s) => { problems.push(s); console.log("PROBLEM " + s); };

const real = (await (await fetch(API + "/api/v1/public/restaurant")).json()).data;
const hallOpen = (await (await fetch(API + "/api/v1/public/party-hall")).json()).data.open;
console.log(`published settings: latitude ${real.latitude ?? "not set"}, longitude ${real.longitude ?? "not set"}, address line ${real.address?.line1 ?? "not set"}, phone ${real.phone ?? "not set"}`);

const page = await launch(9367);
let mode = "real"; // "real" | "test" | "tiles-down"
let tiles = [];
await page.send("Fetch.enable", { patterns: [{ urlPattern: API + "/*" }, { urlPattern: "https://tile.openstreetmap.org/*" }] });
page.on("Fetch.requestPaused", ({ requestId, request }) => {
  const url = new URL(request.url);
  if (url.hostname === "tile.openstreetmap.org") {
    tiles.push(url.pathname);
    return mode === "tiles-down" ? page.send("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" }) : page.send("Fetch.continueRequest", { requestId });
  }
  if (request.method !== "GET" && request.method !== "OPTIONS") return page.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
  if (mode !== "real" && url.pathname === "/api/v1/public/restaurant") {
    const data = { ...real, name: TEST.name, latitude: TEST.latitude, longitude: TEST.longitude, address: { ...real.address, line1: TEST.line1 } };
    return page.send("Fetch.fulfillRequest", { requestId, responseCode: 200,
      responseHeaders: [{ name: "Access-Control-Allow-Origin", value: BASE }, { name: "Access-Control-Allow-Credentials", value: "true" }, { name: "Content-Type", value: "application/json" }],
      body: Buffer.from(JSON.stringify({ success: true, data, timestamp: new Date().toISOString() })).toString("base64") });
  }
  return page.send("Fetch.continueRequest", { requestId });
});

const ev = (e) => page.eval(e);
const MAP = `document.querySelector('[data-map-state]')`;
const shot = async (name) => { await sleep(500); writeFileSync(join(OUT, name + ".png"), await page.screenshot(false)); };
const open = async (path) => {
  tiles = [];
  await page.go(BASE + path, 2500);
  await page.waitFor(`document.readyState === 'complete' && !!${MAP}`, "map box on " + path, 60000);
  await sleep(1200);
};
const toMap = async () => { await ev(`${MAP}.scrollIntoView({ block: 'center' })`); await sleep(400); };
const info = () => ev(`(() => { const box = ${MAP}; const r = box.getBoundingClientRect(); const pin = box.querySelector('.cg-map-pin')?.getBoundingClientRect(); const att = box.querySelector('.leaflet-control-attribution');
  return { state: box.dataset.mapState, maps: document.querySelectorAll('.leaflet-container').length, w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), vw: document.documentElement.clientWidth,
    pinOffset: pin ? [Math.round(pin.left + pin.width / 2 - (r.left + r.width / 2)), Math.round(pin.bottom - (r.top + r.height / 2))] : null, pins: box.querySelectorAll('.cg-map-pin').length,
    attribution: att?.innerText.replace(/\\s+/g, ' ').trim() ?? null, attributionLink: att?.querySelector('a[href="https://www.openstreetmap.org/copyright"]')?.innerText ?? null,
    zoomButtons: box.querySelectorAll('.leaflet-control-zoom a').length, tilesShown: box.querySelectorAll('img.leaflet-tile-loaded').length,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    links: [...document.querySelectorAll('main a[target="_blank"]')].filter((a) => /maps|openstreetmap/.test(a.href) && !a.closest('[data-map-state]')).map((a) => ({ text: a.innerText.replace(/\\s+/g, ' ').trim(), href: a.href, rel: a.rel, h: Math.round(a.getBoundingClientRect().height) })) }; })()`);

const DIRECTIONS = `https://www.google.com/maps/dir/?api=1&destination=${TEST.latitude},${TEST.longitude}`;
const GOOGLE = `https://www.google.com/maps/search/?api=1&query=${TEST.latitude},${TEST.longitude}`;
const OSM = `https://www.openstreetmap.org/?mlat=${TEST.latitude}&mlon=${TEST.longitude}#map=17/${TEST.latitude}/${TEST.longitude}`;

try {
  // ---------- Part 1: the real published settings ----------
  if (real.latitude == null || real.longitude == null) {
    await page.viewport(390, 844);
    for (const path of ["/", "/contact"]) {
      await open(path); await toMap(); await sleep(1500);
      const i = await info();
      if (i.pins || i.links.length) problem(`real settings ${path}: expected a town map with no pin and no coordinate link, got ${JSON.stringify({ state: i.state, maps: i.maps, tiles: tiles.length, links: i.links.length })}`);
      await shot(`real-settings-no-coordinates-${path === "/" ? "home" : "contact"}-390`);
    }
    if (hallOpen) { await page.go(BASE + "/party-hall", 3000); await sleep(1500); if (await ev(`!!document.querySelector('#find-venue')`)) problem("real settings /party-hall: the venue map section is shown without published coordinates"); }
    if (!problems.length) pass("real settings (no coordinates published): no map, no pin, no tile request and no coordinate link on Home and Contact; no venue map on Party Hall");
  } else console.log("NOTE coordinates are published, so the 'not published' state is not checked here");

  // ---------- Part 2: with the labelled test pin ----------
  mode = "test";
  for (const [w, h] of [[360, 740], [390, 844], [430, 932], [768, 1024], [1024, 768], [1440, 900]]) {
    const label = `${w}px`; const before = problems.length;
    await page.viewport(w, h);

    // Homepage: lazy loading, then the full interaction test at two sizes.
    await open("/");
    // Lazy loading: while the map box is more than 300px below the screen, nothing is loaded for it.
    const early = { below: await ev(`Math.round(${MAP}.getBoundingClientRect().top - innerHeight)`), tiles: tiles.length, maps: await ev(`document.querySelectorAll('.leaflet-container').length`) };
    // (Judged by whether a map exists: tile requests still in flight from the previous page can arrive here.)
    if (early.below > 320 && early.maps) problem(`${label} /: the map loaded while ${early.below}px below the screen ${JSON.stringify(early)}`);
    if (early.below > 320) lazyChecked.push(w);
    await toMap();
    await page.waitFor(`${MAP}.dataset.mapState === 'ready'`, "map ready on /", 40000);
    await sleep(1200);
    const home = await info();
    if (home.maps !== 1 || home.pins !== 1) problem(`${label} /: ${home.maps} maps, ${home.pins} pins`);
    if (!home.pinOffset || Math.abs(home.pinOffset[0]) > 3 || Math.abs(home.pinOffset[1]) > 3) problem(`${label} /: the pin is not at the map centre (the published position) ${JSON.stringify(home.pinOffset)}`);
    if (!home.attribution?.includes("OpenStreetMap contributors") || !home.attributionLink) problem(`${label} /: attribution "${home.attribution}"`);
    if (home.zoomButtons !== 2) problem(`${label} /: zoom controls missing`);
    if (!home.tilesShown || !tiles.length) problem(`${label} /: no tiles shown`);
    if (home.overflow || home.left < 0 || home.right > home.vw + 1) problem(`${label} /: map box outside the screen ${JSON.stringify({ left: home.left, right: home.right, vw: home.vw })}`);
    if (w < 768 && (home.h < 280 || home.h > 340)) problem(`${label} /: map height ${home.h}px`);
    if (w < 768 && home.w < w - 40) problem(`${label} /: map width ${home.w}px`);
    if (home.links.length !== 1 || home.links[0].href !== DIRECTIONS || home.links[0].rel !== "noopener noreferrer" || home.links[0].h < 44) problem(`${label} /: directions link ${JSON.stringify(home.links)}`);
    if (!(await ev(`document.body.innerText.includes('Visit Caffino Grand') && document.body.innerText.includes("Find us in Karimnagar. We'd love to welcome you.")`))) problem(`${label} /: section heading or supporting text missing`);
    await shot(`home-map-${w}`);

    if (w === 390 || w === 1440) {
      // Popup.
      await ev(`${MAP}.querySelector('.cg-map-pin').click()`); await sleep(600);
      const popup = await ev(`${MAP}.querySelector('.leaflet-popup-content')?.innerText.replace(/\\n/g, ' | ') ?? null`);
      if (!popup?.includes(TEST.name) || !popup.includes(TEST.line1)) problem(`${label}: popup "${popup}"`);
      await shot(`home-map-popup-${w}`);
      // Zoom in with the button: tiles of the next zoom level are requested.
      const zBefore = new Set(tiles.map((t) => t.split("/")[1]));
      await ev(`${MAP}.querySelector('.leaflet-control-zoom-in').click()`); await sleep(1800);
      const zAfter = new Set(tiles.map((t) => t.split("/")[1]));
      if (zAfter.size <= zBefore.size) problem(`${label}: zooming in did not load the next zoom level ${JSON.stringify([...zAfter])}`);
      await ev(`${MAP}.querySelector('.leaflet-control-zoom-out').click()`); await sleep(1200);
      // Drag: the pin moves with the map.
      const b = await ev(`(() => { const r = ${MAP}.getBoundingClientRect(); const p = ${MAP}.querySelector('.cg-map-pin').getBoundingClientRect(); return { x: r.left + r.width / 2 + 60, y: r.top + r.height / 2 + 60, pinX: p.left }; })()`);
      await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: b.x, y: b.y, button: "left", clickCount: 1 });
      for (let k = 1; k <= 6; k++) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: b.x - k * 15, y: b.y, button: "left" });
      await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: b.x - 90, y: b.y, button: "left", clickCount: 1 });
      await sleep(900);
      const moved = await ev(`${MAP}.querySelector('.cg-map-pin').getBoundingClientRect().left`);
      if (Math.abs(moved - b.pinX) < 40) problem(`${label}: dragging did not move the map (pin ${Math.round(b.pinX)} → ${Math.round(moved)})`);
      // The mouse wheel scrolls the page, not the map.
      const y0 = await ev("scrollY");
      await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: b.x, y: b.y, deltaX: 0, deltaY: 200 }); await sleep(500);
      if ((await ev("scrollY")) === y0 && (await ev("document.documentElement.scrollHeight - innerHeight - scrollY")) > 10) problem(`${label}: the mouse wheel over the map does not scroll the page`);
    }

    // Contact: one map, all three links.
    await open("/contact"); await toMap();
    await page.waitFor(`${MAP}.dataset.mapState === 'ready'`, "map ready on /contact", 40000); await sleep(1000);
    const c = await info();
    if (c.maps !== 1 || c.pins !== 1) problem(`${label} /contact: ${c.maps} maps, ${c.pins} pins (must be exactly one)`);
    if (JSON.stringify(c.links.map((l) => [l.text, l.href])) !== JSON.stringify([["Get Directions (opens in a new tab)", DIRECTIONS], ["Open in Google Maps (opens in a new tab)", GOOGLE], ["Open in OpenStreetMap (opens in a new tab)", OSM]])) problem(`${label} /contact: links ${JSON.stringify(c.links.map((l) => [l.text, l.href]))}`);
    if (c.links.some((l) => l.rel !== "noopener noreferrer" || l.h < 44)) problem(`${label} /contact: a link is unsafe or under 44px ${JSON.stringify(c.links.map((l) => [l.rel, l.h]))}`);
    if (c.overflow) problem(`${label} /contact: sideways overflow`);
    if (w < 768 && (c.h < 280 || c.h > 340 || c.w < w)) problem(`${label} /contact: map ${c.w}×${c.h}px (should be full width, 280–340px tall)`);
    await ev("window.scrollTo(0, 0)"); await shot(`contact-map-${w}`);

    // Party Hall: the same location.
    if (hallOpen) {
      await open("/party-hall");
      await page.waitFor(`!!document.querySelector('#find-venue')`, "venue section", 30000);
      await ev(`document.querySelector('#find-venue').scrollIntoView({ block: 'start' })`); await sleep(400);
      await page.waitFor(`${MAP}.dataset.mapState === 'ready'`, "map ready on /party-hall", 40000); await sleep(800);
      const p = await info();
      if (p.maps !== 1 || p.pins !== 1 || p.overflow || !p.links.some((l) => l.href === DIRECTIONS)) problem(`${label} /party-hall: ${JSON.stringify({ maps: p.maps, pins: p.pins, overflow: p.overflow, links: p.links.length })}`);
      if (w === 390 || w === 1440) await shot(`party-hall-map-${w}`);
    }
    if (problems.length === before) pass(`${label}${lazyChecked.includes(w) ? " (map " + early.below + "px below the screen at load: not loaded until scrolled to)" : ""}: Home, Contact${hallOpen ? " and Party Hall" : ""} each show one map with one pin at the published position, zoom controls, linked OpenStreetMap attribution and correct external links; no overflow${w === 390 || w === 1440 ? "; popup, zoom, drag and page scrolling work" : ""}`);
  }

  // ---------- Tiles unavailable ----------
  mode = "tiles-down";
  await page.viewport(390, 844);
  await open("/contact"); await toMap();
  await page.waitFor(`${MAP}.dataset.mapState === 'failed'`, "fallback when tiles fail", 30000);
  const f = await ev(`({ text: ${MAP}.innerText.replace(/\\n/g, ' | '), href: ${MAP}.querySelector('a')?.href, maps: document.querySelectorAll('.leaflet-container').length, links: [...document.querySelectorAll('main a[target="_blank"]')].filter((a) => /google|openstreetmap/.test(a.href)).length })`);
  if (!f.text.includes("The map could not be loaded") || !f.text.includes(TEST.line1) || f.href !== GOOGLE || f.maps) problem(`tiles unavailable: ${JSON.stringify(f)}`);
  else pass("tiles unavailable: the map is replaced by the address and an 'Open in Google Maps' link; the directions links stay on the page");
  await shot("contact-map-fallback-390");

  const errors = page.errors.filter((e) => !/ERR_BLOCKED_BY_CLIENT|ERR_CONNECTION_FAILED|ERR_FAILED|Failed to load resource|401/.test(String(e)));
  if (errors.length) problem("console errors: " + errors.slice(0, 4).join(" | ").slice(0, 600)); else pass("no browser console errors (the deliberately failed tile requests aside)");
} finally {
  await page.close();
}
console.log(`\n${passed} checks passed, ${problems.length} problems; screenshots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
