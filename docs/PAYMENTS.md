# Online payments (Phase 9) — Razorpay, Test Mode only

Online payments for **food orders** and **party hall advance and balance** use Razorpay. This phase runs
in **Razorpay Test Mode only**: live keys are refused at start-up and no live payment option exists.
Cash and counter-UPI payments (food) and manually recorded hall payments work exactly as before.

| | |
|---|---|
| Provider | Razorpay Standard Checkout + Orders / Payments / Refunds API + webhooks |
| Mode | **Test Mode**. `rzp_live_…` keys are refused unless `CAFFINO_PAYMENTS_LIVE_APPROVED=true`, which is **not approved** |
| Methods offered | UPI, debit and credit cards, net banking. Wallets hidden (`RAZORPAY_ALLOW_WALLETS=true` shows them). EMI / pay-later hidden |
| Capture | Razorpay Dashboard **auto-capture** (approved). The server never captures |
| Unpaid order window | 15 minutes, `PAYMENT_PENDING_ORDER_WINDOW` (approved) |
| Reconciliation | Every 10 minutes (re-check) + daily summary 06:00 IST + "Check now" for owners and managers |
| Who refunds | Owner and Manager (`payments.refund`), full or partial, reason required, audited |

---

## 1. Existing architecture reused (no second payment system)

Phase 7 (V7) already had the tables and rules; Phase 9 plugs Razorpay into them.

| Piece | Role |
|---|---|
| `PaymentGateway` | One interface. `UnavailablePaymentGateway` (no keys) or `RazorpayGateway` (Test Mode), chosen at start-up by `PaymentGatewayConfig` |
| `payments` | One row per payment attempt. **One Razorpay order per food order** (retries reuse it), at most one open attempt per hall booking |
| `payment_transactions` | Append-only trail: every authorisation / capture / failure, with its source (checkout, webhook, reconciliation, staff). `(razorpay_payment_id, type)` unique |
| `PaymentEventProcessor` | The only place that applies provider events: payment row lock, duplicates ignored, amount checked, never downgrades |
| `payment_webhook_events` | Every delivery stored before processing; `(provider, event_id)` unique; invalid signatures never processed |
| `refunds` | Refund rows; a database trigger refuses a total above the payment; idempotency key unique |
| `booking_payments` | Hall payments (manual and online); the database keeps `advance_paid_amount` = received − refunded |
| Database guards | Order cannot be PAID without a captured payment; one successful payment per order; confirmed hall booking keeps its full advance |

V13 (additive, corrected by V14) adds: `PARTY_HALL_BALANCE` purpose, one Razorpay order per food order, one open hall attempt,
refund source / retry tracking, `booking_payments.refunded_amount`, refund-state checks and the
`payment_reconciliation_reports` table. See `database/MIGRATION-GUIDE.md`.

## 2. Food order flow

1. Checkout with **Pay online** → the server prices the order, saves it as **PENDING_PAYMENT** (invisible to
   the kitchen), creates the payment attempt and a Razorpay order for the **server total in paise**.
   If Razorpay cannot be reached the whole order is rolled back ("Online payment could not be started").
2. The tracking page (`/orders/{n}?pay=1`) opens Razorpay Checkout. The browser gets only the public key id,
   the Razorpay order id, the amount and display details (business name "Caffino Grand", the approved logo).
   Email is prefilled only if the customer already has one; it is never required.
3. On success Checkout returns ids + signature to `POST /customers/me/orders/{n}/payment/verify`. The server
   (a) checks the signature (HMAC-SHA256, constant-time), (b) **reads the payment from the Razorpay API**,
   (c) checks it belongs to this order, and (d) applies what Razorpay reports. **The browser result alone
   never marks anything captured.** If Razorpay cannot be reached, nothing changes and the page shows
   "confirming"; the webhook or reconciliation finishes it.
4. Captured → order **PLACED** and **PAID**, sent to the kitchen, pickup code shown.
5. Failed / closed → "No money was taken for this attempt" and **Try payment again** (same Razorpay order,
   so the customer can never be charged twice for one order).
6. Not paid within **15 minutes** → after a last check with Razorpay, the order is cancelled, the coupon use
   released and the attempt closed. An authorised payment still being captured is never cancelled.
7. Money that arrives **after** the order was cancelled or rejected is refunded in full automatically
   (there is nothing to fulfil). Rejecting a paid online order also refunds it in full (approved design).

Customer cancellation of a **paid** online order is not possible online ("please call the restaurant");
any refund is then an owner/manager decision under the applicable policy (no automatic entitlement).

## 3. Party hall advance and balance

* The enquiry page offers **Pay advance** while the enquiry is quoted or the date is held and the advance
  is not fully received, and **Pay balance** (quoted total − received) once the booking is confirmed.
* A captured payment is recorded as a RECEIVED hall payment (method "Online (Razorpay)").
  **It never confirms the booking**: staff confirm once the full advance is received (Phase 8 rule F).
* **Checkout can never charge an amount that is no longer due** (verification round):
  * Every **Pay** creates a fresh Razorpay order for the amount due at that moment and closes any earlier one.
  * Any staff change that affects what is owed (quote, confirm, lost, cancel, record or void a payment)
    immediately closes open online attempts (`FOR UPDATE SKIP LOCKED`, so an attempt being captured at that
    instant is never blocked).
  * While Checkout is open, the page re-checks the amount due every 8 seconds and **closes Checkout** if it
    changed ("The amount due has changed to ₹… This payment screen was closed and nothing was charged.").
  * Hall Checkout closes itself after **10 minutes**.
  * Staff see a warning in the enquiry panel and the Record-payment dialog while a customer may be paying
    online ("The customer opened online payment for ₹… at …").
  * Kept as safeguards: the server still verifies every payment with Razorpay, and money that still arrives on a
    closed checkout (a payment completed in the same second) is recorded, audited as
    `payment.stale_checkout_paid`, and listed in the reconciliation summary (`HALL_STALE_CHECKOUT`) for a
    refund check. Payments above the quoted total remain flagged as before (`HALL_OVERPAID`).
* Online hall payments are **refunded, never voided**. A refund that would leave a confirmed booking below
  its advance is refused ("cancel the booking first"). **Cancelling a booking never refunds automatically**:
  staff decide under the configured cancellation policy and refund from Admin → Payments.
* Money received for a closed enquiry, or above the quoted total, is recorded (it was taken), audited and
  listed in the reconciliation summary for staff.

## 4. Webhooks

`POST /api/v1/webhooks/razorpay` — no session, no CSRF token; the signature is the authentication.

Order of work: **size check (256 KB) → parse → verify signature over the exact bytes → store → lock the
stored row → process → mark PROCESSED / IGNORED / FAILED → answer**.

| Case | Behaviour |
|---|---|
| Duplicate delivery (same `X-Razorpay-Event-Id`) | Stored once; acknowledged 200; not applied again |
| Two deliveries at the same moment | The second waits on the stored row, then sees PROCESSED |
| Same payment, different events (`payment.captured` + `order.paid`) | One CAPTURE transaction (unique per provider payment and type) |
| Late / out of order (authorised after captured, failed after captured) | Kept in the trail, never downgrades |
| A failure while another attempt is authorised | Authorisation kept |
| Checkout result and webhook together | Applied once (payment row lock + unique transaction) |
| Wrong amount | FAILED transaction `AMOUNT_MISMATCH`, nothing paid, audited, in the daily summary |
| Invalid / missing signature | 400; stored under its own hash (can never block the real event id), never processed, audited; storage rate-limited per IP |
| Unknown event type, or an order not created by this app | 200, stored as IGNORED |
| Processing error | 500 + FAILED with the error, so Razorpay retries; reconciliation also retries (max 10) |

Events used: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`,
`refund.processed`, `refund.failed`.

## 5. Refunds

* Admin → Payments → payment → **Refund**: amount (default: everything still refundable; partial allowed)
  and a **required reason**. Each dialog sends one `Idempotency-Key`, so a double click or retry never
  refunds twice. The amount is checked against what is left (pending + processed refunds), and again by
  the database trigger.
* The refund row is saved first (PENDING), then sent to Razorpay after commit with our unique receipt
  (`rf_` + 32 hex). **Duplicate protection:**
  * our per-dialog `Idempotency-Key` (unique in the database, re-checked under the payment row lock, so two
    identical requests at the same moment get one refund);
  * the dialog ignores a second click while the first request is in flight;
  * Razorpay refuses a second refund with the same receipt ("Duplicate receipt found"); the app then looks the
    refund up and adopts it rather than failing it;
  * an uncertain attempt (timeout / 5xx) stays PENDING and is **never sent again without first asking Razorpay
    for it by receipt**; if Razorpay cannot be reached, nothing is sent.
* `X-Refund-Idempotency` is **not sent by default** (`RAZORPAY_REFUND_IDEMPOTENCY_HEADER=false`). Razorpay
  documents it only for its idempotent-refund feature, and in Test Mode a request carrying our first key format
  (`staff:<uuid>`) was refused. When the header is switched on, the key is the refund id without dashes
  (32 letters and digits, stable per refund) and the format is checked before sending.
* When Razorpay refuses a refund, its **sanitised** error detail (HTTP status, `code`, `description`, `source`,
  `step`, `reason`, `field`) is stored on the failed refund (V15 `refunds.provider_error`), written to the log and
  the `payment.refund_failed` audit entry, and shown in Admin → Payments. Razorpay `metadata`, ids, emails,
  phone / card / account numbers and URLs are never kept.
* Webhooks and reconciliation move refunds to PROCESSED or FAILED.
* Payment and order status follow: PARTIALLY_REFUNDED / REFUNDED. Customers see each refund on the
  tracking page ("Refund in progress" / "Refunded"), with no promise of a bank timeline.
* Refunds made directly in the Razorpay Dashboard are picked up from their webhook and recorded as
  "Razorpay Dashboard" refunds, so totals stay right.
* Counter payments (cash / UPI at the counter, manual hall payments) are **not** refunded online.

Audit actions: `payment.online_started`, `payment.captured`, `payment.failed`, `payment.amount_mismatch`,
`payment.signature_rejected`, `payment.webhook_rejected`, `payment.received_on_closed_booking`,
`payment.refund_requested` (with the staff member and reason), `payment.refund_processed`,
`payment.refund_failed`, `payment.rechecked`, `payment.reconciliation_run`, `order.payment_expired`.
No card data, signatures or secrets are written to the audit log.

## 6. Reconciliation and status consistency

* **Every 10 minutes**: unfinished online payments (not updated for 5 min, last 3 days) are re-read from
  Razorpay (`GET /orders/{id}/payments`) and applied; pending refunds are submitted or re-read; money still
  held for closed food orders is refunded; failed webhook events are retried.
* **Every minute**: unpaid online orders past the window are cancelled (after a final check).
* **Daily at 06:00 IST** (and **Check now**): the same plus a summary of the last 24 hours — received,
  refunded, failed, re-checked and corrected — and a list of anything that needs a person:
  amount mismatches, authorised but not captured (> 30 min: check auto-capture), money held for a closed
  order, refunds pending > 1 day or failed, failed webhooks, invalid signatures, hall payments above the
  quote or for a closed enquiry, and Razorpay being unreachable.
* **Re-check with Razorpay** on any payment (owners and managers).

All jobs lock the rows they change (payment before order everywhere), so overlapping runs or several API
servers are safe. Jobs can be switched off with `PAYMENT_JOBS_ENABLED=false` (the tests do this).

## 7. Who sees what

Admin → **Payments** is a sidebar entry added in Phase 9 (after Party hall). It is built only from the existing
admin components and tokens; its position and the updated mobile-menu note are a recorded design deviation —
see [DESIGN-AUDIT.md §7.1](DESIGN-AUDIT.md).

| | Owner | Manager | Kitchen staff | Customer |
|---|---|---|---|---|
| Admin → Payments (list, detail, trail, webhooks, reconciliation, re-check) | ✓ | ✓ | — (403, no menu item) | — |
| Refunds | ✓ | ✓ | — | — |
| Orders board payment labels (Paid online / Refunded …) | ✓ | ✓ | ✓ | — |
| Own order / enquiry payment status, pay, retry, refunds | | | | ✓ (own only; others answer 404) |

## 8. Security

* Secrets only in the API environment (`.env` at the repository root or next to the API, both git-ignored).
  Only the **public key id** reaches the browser. Secrets are never logged (`RazorpayProperties.toString`
  hides them; provider error bodies are reduced to their description), never stored, never in screenshots.
* Start-up refuses: live keys without approval, keys partly set, a webhook secret under 16 characters,
  a non-HTTPS Razorpay URL (plain http only for localhost test fakes).
* Amounts are always computed on the server; the Razorpay order is checked to carry the same amount.
* Checkout is loaded only from `https://checkout.razorpay.com/v1/checkout.js`, only when a payment starts.
* **Content-Security-Policy** (web app, `src/lib/csp.ts`, set in `next.config.ts`). Because the site uses
  Partial Prerendering, per-request nonces are not possible (Next.js CSP guide), so scripts are limited to this
  origin plus inline, and the only other script host is Razorpay:

  | Directive | Customer pages | Admin pages |
  |---|---|---|
  | `script-src` | `'self' 'unsafe-inline'` + `https://checkout.razorpay.com` | `'self' 'unsafe-inline'` |
  | `frame-src` | `https://www.google.com` (Maps) + `https://api.razorpay.com` `https://checkout.razorpay.com` | `https://www.google.com` |
  | `connect-src` | `'self'`, the API and its WebSocket + `https://api.razorpay.com` `https://lumberjack.razorpay.com` | `'self'`, the API and its WebSocket |
  | Also | `default-src 'self'`; `img-src 'self' data: blob: https:`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests` when the site URL is HTTPS | same |

  Razorpay is allowed on all customer pages because checkout → order tracking is a client-side navigation
  that keeps the first page's policy. Verified: the **real** Razorpay Checkout loads and opens its frame with
  no violation (`e2e/csp-razorpay.mjs`), admin pages block it, and every page of the responsive suite and the
  payments browser test runs with zero CSP violations.
* Rate limits: starting a payment 20 / 10 min, verifying 30 / 10 min per customer; invalid webhooks 30 / 10 min per IP.
* All provider ids in URLs are validated (`[A-Za-z0-9_]{1,64}`); HTTP calls have 5 s connect / 15 s read timeouts.

## 9. Configuration

```
RAZORPAY_KEY_ID=rzp_test_...          # Test Mode key id (public)
RAZORPAY_KEY_SECRET=...               # server only
RAZORPAY_WEBHOOK_SECRET=...           # server only; same value in Dashboard → Webhooks
# optional: RAZORPAY_ENABLED=true  RAZORPAY_ALLOW_WALLETS=false  PAYMENT_PENDING_ORDER_WINDOW=PT15M
#           RAZORPAY_REFUND_IDEMPOTENCY_HEADER=false  (see §5)
```

Put them in the API's `.env` (repository root `.env`, or `apps/api/.env`). Never paste them into chat,
tickets or screenshots. With none of the three set, online payment stays "coming soon" and nothing else
changes. The restaurant setting **Online payment enabled** must also be on (it is by default).

### Razorpay Dashboard (Test Mode)

1. **Account & Settings → Payment capture**: Automatic (approved).
2. **Payment methods**: UPI, cards, net banking on; wallets optional.
3. **Checkout**: make email optional (the app does not require it).
4. **Webhooks → Add**: URL `https://<public-host>/api/v1/webhooks/razorpay`, secret = `RAZORPAY_WEBHOOK_SECRET`,
   events: payment.authorized, payment.captured, payment.failed, order.paid, refund.created, refund.processed, refund.failed.

### Account / KYC status

The KYC (activation) status **cannot be read with Test Mode keys or through the API**, and no keys were
present in `.env` when Phase 9 was built, so it is **not verified**. Check it in the Razorpay Dashboard
(Account & Settings → Activation / Business details). Test Mode works whatever the KYC status is; live
payments would need an activated account **and** your explicit approval. Live mode stays disabled.

## 10. Local webhook testing with Cloudflare Tunnel

Razorpay needs a public HTTPS URL. Use Cloudflare Tunnel; expose **only the webhook path**.

**Recommended: named tunnel, webhook path only** (needs a Cloudflare account and a domain):

```
cloudflared tunnel login
cloudflared tunnel create caffino-dev
cloudflared tunnel route dns caffino-dev pay-dev.<your-domain>
```

`~/.cloudflared/config.yml`:

```yaml
tunnel: caffino-dev
credentials-file: <path to the tunnel credentials json>
ingress:
  - hostname: pay-dev.<your-domain>
    path: ^/api/v1/webhooks/razorpay$
    service: http://localhost:8080
  - service: http_status:404          # nothing else of the API is reachable
```

Run `cloudflared tunnel run caffino-dev` and set the Razorpay webhook URL to
`https://pay-dev.<your-domain>/api/v1/webhooks/razorpay`.

**Quick tunnel (used for the Phase 9 verification):** a Quick Tunnel cannot filter paths, so point it at the
webhook-only gateway instead of the API:

```
node infrastructure/dev/webhook-only-gateway.mjs --port 8090 --api http://127.0.0.1:8080
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8090
```

The gateway forwards only `POST /api/v1/webhooks/razorpay` (with the Razorpay signature and event-id headers)
and answers 404 to everything else; checked from the public URL: `/`, API docs, health, public and admin API
paths all 404. Run the API with `--springdoc.api-docs.enabled=false --springdoc.swagger-ui.enabled=false` as
well. Use it only for a short session, then stop the tunnel and gateway and **disable or delete the webhook in
the Razorpay Dashboard** (the trycloudflare URL stops working).

Security requirements for the tunnel:
* Expose only port 8080 (never PostgreSQL 5433, Redis or the web dev server) and only the webhook path.
* Keep `RAZORPAY_WEBHOOK_SECRET` long and random; the API rejects unsigned or wrongly signed calls.
* Do not run the tunnel against a database with real customer data; stop it when not testing.
* The tunnel credentials file is a secret; keep it out of the repository.

## 11. Testing

* **Backend (no network, no keys):** `FakeRazorpay` (in-process HTTP server) implements the Razorpay calls the
  app makes. `RazorpayPaymentsApiTest` (37 tests): checkout, verification (forged signature, authorised-only,
  provider down), retries, webhooks (duplicate, concurrent with checkout, out of order, invalid signature,
  wrong amount, unknown), unpaid expiry, late payment refund, reject refund, partial / duplicate / lost-response
  refunds, Dashboard refunds, reconciliation and daily summary, permissions, no secrets stored, party hall
  advance + balance + refund guard + no automatic refund on cancellation + stale checkout closed, refund key format, uncertain-refund look-up, duplicate receipt, concurrent refunds, Razorpay error detail. `RazorpaySafetyTest` (10): signature
  vectors, the start-up guards, refund header on/off and error-detail capture. `ProviderErrorTest` (3): sanitising. `PaymentIntegrityTest` / `MigrationTest`: V13–V15 constraints.
* **Frontend (Vitest):** payment panel states, Checkout options (public key only, wallets hidden), retry,
  hall advance / balance, refund dialog validation and idempotency key, Payments menu permissions.
* **Browser:** `node e2e/payments.mjs <api-log>` with the API started with the fake settings below; the script
  serves a fake Checkout in place of `checkout.razorpay.com` and runs a fake Razorpay on `127.0.0.1:4010`.

```
RAZORPAY_KEY_ID=rzp_test_E2EFAKEKEY00001
RAZORPAY_KEY_SECRET=e2e-fake-key-secret-not-real-0001
RAZORPAY_WEBHOOK_SECRET=e2e-fake-webhook-secret-not-real-0001
RAZORPAY_API_BASE_URL=http://127.0.0.1:4010
```

* **Tests never use real keys:** the test configuration forces `caffino.razorpay.enabled=false` (even when the
  root `.env` has Test Mode keys); only `RazorpayPaymentsApiTest` enables a provider, pointed at the fake.
  `TestIsolationTest` guards this. (Before this fix one test run created an unpaid Test Mode order,
  `CG-ORDER-24`, on the real account.)
* The fakes enforce Razorpay's rules seen in Test Mode: idempotency-key characters, duplicate receipts, and the
  generic "invalid request sent" refusal with Razorpay's error shape (including `metadata`, which must never be
  stored).

## 12. Real Test Mode verification (2026-11-12)

Run against Razorpay Test Mode with the owner's keys, webhooks through the Quick Tunnel + gateway (§10):

| Check | Result |
|---|---|
| Credentials | present, `rzp_test_…`, accepted by a read-only API call; webhook secret proven by signature-valid deliveries |
| Failed payment (net banking test bank "Failure") | `payment.failed` webhook, valid signature; order stays waiting, "No money was taken", retry offered |
| Retry and successful payment (same Razorpay order) | `payment.authorized`, `order.paid`, `payment.captured` webhooks, all valid and applied once (real out-of-order delivery: `order.paid` before `payment.captured`); order #28 PLACED and PAID |
| Duplicate delivery (replayed) | 200, not applied again |
| Delayed / re-delivered events under new ids | stored and processed, no duplicate transactions |
| Late failure after capture (signed locally) | recorded, never un-captures |
| Invalid signature through the public URL | 400, stored separately, never processed |
| Partial refunds (₹30, ₹48 from Admin → Payments) | processed at Razorpay; `refund.created` / `refund.processed` webhooks valid; payment PARTIALLY_REFUNDED, ₹78 refunded, matches Razorpay |
| Reconciliation (**Check now**) | ran; summary stored |
| Live mode | disabled throughout |

### Known issue — unresolved, cause not confirmed

In Test Mode, every refund request for the **full remaining refundable amount** of the test payment was
refused by Razorpay with HTTP 400 `BAD_REQUEST_ERROR` "invalid request sent" (₹80 with nothing refunded, three
times; ₹2 after ₹78 had been refunded), with no `source` / `step` / `reason` / `field`. Partial refunds that
leave a balance succeeded. Request format, amount units and the idempotency header were ruled out (details and
safe probes in [payments/RAZORPAY-SUPPORT-EVIDENCE.md](payments/RAZORPAY-SUPPORT-EVIDENCE.md)). This is an
observed pattern only; it has been prepared for Razorpay support. Until it is resolved, a full refund of an
online payment may fail and be recorded as FAILED (nothing is refunded, nothing is lost; staff see Razorpay's
reason and can refund from the Razorpay Dashboard if needed). Automatic full refunds (order rejected, payment
after the order closed) would be affected in the same way and would show up as `REFUND_FAILED` in the daily
summary.

## 13. Not in Phase 9

Live payments; payment links by SMS / WhatsApp / email; automatic refunds on customer cancellation; GST
invoices and settlement reports; server-side capture (auto-capture is used).
