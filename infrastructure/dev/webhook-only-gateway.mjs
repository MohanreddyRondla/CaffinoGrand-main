// Local-development gateway for testing Razorpay webhooks through a Cloudflare Quick Tunnel.
//
// A Quick Tunnel (`cloudflared tunnel --url …`) cannot filter paths, so pointing it at the API would publish
// every endpoint (including API docs in the `local` profile). Point the tunnel at this gateway instead: it
// forwards ONLY `POST /api/v1/webhooks/razorpay` to the API and answers 404 to everything else.
//
// Usage:  node infrastructure/dev/webhook-only-gateway.mjs [--port 8090] [--api http://127.0.0.1:8080] [--record <file.jsonl>]
//         cloudflared tunnel --url http://127.0.0.1:8090
//
// --record appends each delivery (headers needed for a replay + raw body) to a local JSONL file so that duplicate
// and delayed deliveries can be replayed during testing. It holds Test Mode payment payloads: keep it outside the
// repository and delete it afterwards. No secret is ever written (the signature is an HMAC, not the secret).
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const PORT = Number(arg("--port", "8090"));
const API = arg("--api", "http://127.0.0.1:8080").replace(/\/+$/, "");
const RECORD = arg("--record", null);
const PATH = "/api/v1/webhooks/razorpay";
const MAX = 256 * 1024;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://gateway");
  const when = new Date().toISOString();
  if (req.method !== "POST" || url.pathname !== PATH || url.search) {
    console.log(`${when} 404 ${req.method} ${url.pathname}`);
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    req.resume();
    return;
  }
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX) {
      res.writeHead(413).end();
      return;
    }
    chunks.push(c);
  }
  const body = Buffer.concat(chunks);
  const headers = { "Content-Type": req.headers["content-type"] ?? "application/json" };
  for (const h of ["x-razorpay-signature", "x-razorpay-event-id"]) if (req.headers[h]) headers[h] = req.headers[h];
  const ip = req.headers["cf-connecting-ip"] ?? req.socket.remoteAddress;
  if (ip) headers["X-Forwarded-For"] = String(ip);
  let status = 502;
  try {
    const r = await fetch(API + PATH, { method: "POST", headers, body });
    status = r.status;
    res.writeHead(status).end();
  } catch {
    res.writeHead(502).end();
  }
  let event = "?";
  try { event = JSON.parse(body.toString("utf8")).event ?? "?"; } catch { /* not JSON */ }
  console.log(`${when} ${status} POST ${PATH} event=${event} id=${req.headers["x-razorpay-event-id"] ?? "-"} bytes=${body.length}`);
  if (RECORD) {
    appendFileSync(RECORD, JSON.stringify({ at: when, status, event, eventId: req.headers["x-razorpay-event-id"] ?? null,
      signature: req.headers["x-razorpay-signature"] ?? null, body: body.toString("base64") }) + "\n");
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`webhook-only gateway on http://127.0.0.1:${PORT} → ${API}${PATH} (everything else 404)`));
