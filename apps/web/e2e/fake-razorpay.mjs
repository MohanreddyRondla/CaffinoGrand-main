// Stand-in for Razorpay used by the payments browser test: no network access, no real keys, no money.
//
// * A small Razorpay REST API (orders, payments, refunds) that the Caffino API is pointed at with
//   RAZORPAY_API_BASE_URL. It checks Basic auth with the fake test key.
// * A fake Checkout script. The browser test intercepts https://checkout.razorpay.com/v1/checkout.js
//   and serves this instead, so the real page code (lib/payments.ts) runs unchanged.
// * Signed webhooks (payment.captured / payment.failed / refund.processed) sent to the API, like Razorpay.
//
// All ids contain "E2E" so the test can clean up exactly what it created.
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

export const FAKE_KEY_ID = "rzp_test_E2EFAKEKEY00001";
export const FAKE_KEY_SECRET = "e2e-fake-key-secret-not-real-0001";
export const FAKE_WEBHOOK_SECRET = "e2e-fake-webhook-secret-not-real-0001";

const hmac = (secret, data) => createHmac("sha256", secret).update(data).digest("hex");

export function startFakeRazorpay({ port = 4010, webhookUrl }) {
  let seq = 0;
  const orders = new Map();
  const payments = new Map();
  const refunds = new Map();
  const webhooks = [];
  const auth = "Basic " + Buffer.from(`${FAKE_KEY_ID}:${FAKE_KEY_SECRET}`).toString("base64");
  const now = () => Math.floor(Date.now() / 1000) + seq;

  const sendWebhook = async (event, payload) => {
    const body = JSON.stringify({ entity: "event", account_id: "acc_E2E", event, contains: Object.keys(payload), payload, created_at: now() });
    const id = `evt_E2E${++seq}`;
    try {
      const r = await fetch(webhookUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-Razorpay-Signature": hmac(FAKE_WEBHOOK_SECRET, body), "X-Razorpay-Event-Id": id }, body });
      webhooks.push({ event, status: r.status });
    } catch (e) {
      webhooks.push({ event, status: 0, error: String(e) });
    }
  };

  const createRefund = (paymentId, amount, receipt) => {
    const id = `rfnd_E2E${++seq}`;
    const r = { id, entity: "refund", amount, currency: "INR", payment_id: paymentId, receipt, status: "processed", created_at: now() };
    refunds.set(id, r);
    const p = payments.get(paymentId);
    p.amount_refunded = [...refunds.values()].filter((x) => x.payment_id === paymentId).reduce((s, x) => s + x.amount, 0);
    if (p.amount_refunded >= p.amount) p.status = "refunded";
    setTimeout(() => sendWebhook("refund.processed", { refund: { entity: r }, payment: { entity: p } }), 300);
    return r;
  };

  const server = createServer(async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" });
      res.end(JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return json(204, {});
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    const url = new URL(req.url, "http://x");
    const parts = url.pathname.split("/");

    // ---- browser side (fake Checkout) ----
    if (req.method === "POST" && url.pathname === "/__checkout/pay") {
      const order = orders.get(body.order_id);
      if (!order) return json(400, { error: "unknown order" });
      const id = `pay_E2E${++seq}`;
      const failed = body.outcome === "failed";
      const p = { id, entity: "payment", amount: order.amount, currency: "INR", status: failed ? "failed" : "captured", order_id: order.id,
        method: body.method ?? "upi", captured: !failed, amount_refunded: 0, created_at: now(),
        ...(failed ? { error_code: "BAD_REQUEST_ERROR", error_description: "Payment declined by the bank (test)" } : {}) };
      payments.set(id, p);
      if (!failed) order.status = "paid";
      setTimeout(() => sendWebhook(failed ? "payment.failed" : "payment.captured", { payment: { entity: p } }), 400);
      return json(200, failed
        ? { error: { description: p.error_description } }
        : { razorpay_payment_id: id, razorpay_order_id: order.id, razorpay_signature: hmac(FAKE_KEY_SECRET, `${order.id}|${id}`) });
    }

    // ---- server side (Razorpay REST API) ----
    if (req.headers.authorization !== auth) return json(401, { error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } });
    if (req.method === "POST" && url.pathname === "/v1/orders") {
      const id = `order_E2E${++seq}`;
      const o = { id, entity: "order", amount: body.amount, currency: body.currency, receipt: body.receipt, status: "created", created_at: now() };
      orders.set(id, o);
      return json(200, o);
    }
    if (req.method === "GET" && parts[2] === "orders" && parts[4] === "payments") {
      const items = [...payments.values()].filter((p) => p.order_id === parts[3]);
      return json(200, { entity: "collection", count: items.length, items });
    }
    if (req.method === "GET" && parts[2] === "payments" && parts.length === 4) {
      const p = payments.get(parts[3]);
      return p ? json(200, p) : json(400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
    }
    if (req.method === "POST" && parts[2] === "payments" && parts[4] === "refund") {
      const key = req.headers["x-refund-idempotency"];
      if (key !== undefined && !/^[A-Za-z0-9_-]+$/.test(key)) {
        return json(400, { error: { code: "BAD_REQUEST_ERROR", description: "The idempotency key must only contain alphanumeric characters, underscores, and hyphens." } });
      }
      const p = payments.get(parts[3]);
      const already = [...refunds.values()].filter((r) => r.payment_id === parts[3]).reduce((s, r) => s + r.amount, 0);
      if (body.receipt && [...refunds.values()].some((r) => r.payment_id === parts[3] && r.receipt === body.receipt)) {
        return json(400, { error: { code: "BAD_REQUEST_ERROR", description: "Duplicate receipt found for this refund request." } });
      }
      if (!p || already + body.amount > p.amount) return json(400, { error: { code: "BAD_REQUEST_ERROR", description: "The refund amount provided is greater than amount captured" } });
      return json(200, createRefund(parts[3], body.amount, body.receipt));
    }
    if (req.method === "GET" && parts[2] === "payments" && parts[4] === "refunds") {
      const items = [...refunds.values()].filter((r) => r.payment_id === parts[3]);
      return json(200, { entity: "collection", count: items.length, items });
    }
    if (req.method === "GET" && parts[2] === "refunds") {
      const r = refunds.get(parts[3]);
      return r ? json(200, r) : json(400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
    }
    return json(404, { error: { code: "NOT_FOUND", description: "Unknown endpoint" } });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({
    url: `http://127.0.0.1:${port}`, orders, payments, refunds, webhooks, close: () => new Promise((r) => server.close(r)),
  })));
}

/**
 * Fake Razorpay Checkout (served in place of checkout.razorpay.com/v1/checkout.js). Same constructor,
 * options, handler, ondismiss and "payment.failed" event as the real one; renders a simple panel with
 * "Pay", "Fail" and "Close" so the browser test can act as the customer.
 */
export function fakeCheckoutScript(fakeUrl) {
  return `(() => {
  // Calls go to a Razorpay URL (allowed by the site CSP); the browser test intercepts them and forwards to the fake.
  void ${JSON.stringify(fakeUrl)};
  class Razorpay {
    constructor(options) { this.options = options; this.failed = []; window.__lastCheckoutOptions = JSON.parse(JSON.stringify({ ...options, handler: undefined, modal: undefined })); }
    on(event, cb) { if (event === 'payment.failed') this.failed.push(cb); }
    close() { document.getElementById('fake-razorpay')?.remove(); window.__checkoutClosedByPage = true; this.options.modal?.ondismiss?.(); }
    open() {
      const o = this.options;
      const box = document.createElement('div');
      box.id = 'fake-razorpay';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', 'Razorpay Checkout (test stand-in)');
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif';
      box.innerHTML = '<div style="background:#fff;border-radius:12px;width:360px;max-width:92vw;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.3)">'
        + '<div style="display:flex;gap:10px;align-items:center;margin-bottom:12px"><img src="' + o.image + '" alt="" style="width:40px;height:40px;border-radius:8px">'
        + '<div><strong>' + o.name + '</strong><div style="font-size:12px;color:#666">' + o.description + '</div></div></div>'
        + '<div style="font-size:12px;background:#fff6dd;border-radius:6px;padding:6px 8px;margin-bottom:12px">Test Mode · Razorpay Checkout stand-in for automated tests</div>'
        + '<div style="font-size:28px;font-weight:700;margin-bottom:14px">₹' + (o.amount / 100).toLocaleString('en-IN') + '</div>'
        + '<div style="font-size:13px;color:#444;margin-bottom:14px">UPI · Cards · Net banking</div>'
        + '<button data-act="pay" style="width:100%;padding:12px;border:0;border-radius:8px;background:' + (o.theme?.color || '#333') + ';color:#fff;font-weight:600;margin-bottom:8px">Pay with UPI (test success)</button>'
        + '<button data-act="fail" style="width:100%;padding:10px;border:1px solid #c0392b;color:#c0392b;background:#fff;border-radius:8px;margin-bottom:8px">Simulate failed payment</button>'
        + '<button data-act="close" style="width:100%;padding:10px;border:1px solid #ccc;background:#fff;border-radius:8px">Close</button>'
        + '<p data-msg style="color:#c0392b;font-size:13px;margin:8px 0 0"></p></div>';
      document.body.appendChild(box);
      const done = () => box.remove();
      box.querySelector('[data-act=close]').onclick = () => { done(); o.modal?.ondismiss?.(); };
      box.querySelector('[data-act=fail]').onclick = async () => {
        const r = await fetch('https://api.razorpay.com/__e2e/checkout/pay', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ order_id: o.order_id, outcome: 'failed', method: 'card' }) }).then(x => x.json());
        box.querySelector('[data-msg]').textContent = r.error.description;
        this.failed.forEach(cb => cb({ error: r.error }));
      };
      box.querySelector('[data-act=pay]').onclick = async () => {
        const r = await fetch('https://api.razorpay.com/__e2e/checkout/pay', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ order_id: o.order_id, outcome: 'captured', method: 'upi' }) }).then(x => x.json());
        done();
        o.handler(r);
      };
    }
  }
  window.Razorpay = Razorpay;
})();`;
}
