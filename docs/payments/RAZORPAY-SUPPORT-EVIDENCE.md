# Razorpay support evidence — full refunds refused in Test Mode

**Status: unresolved. The cause is not confirmed.** Prepared 2026-11-12 for a Razorpay support ticket.
Contains only Test Mode identifiers and sanitised error text. No API keys, secrets, or customer
personal data (name, phone, email, bank details) are included.

## Summary for the ticket

> In Test Mode, refund requests through the Refunds API (`POST /v1/payments/{id}/refund`) for a captured
> net banking payment are refused with HTTP 400 `BAD_REQUEST_ERROR` "invalid request sent" whenever the
> requested amount equals the full remaining refundable amount. Partial refunds that leave a balance on
> the payment succeed. No `source`, `step`, `reason` or `field` is returned. Could you tell us why these
> requests were refused?

## Payment

| | |
|---|---|
| Mode | Test Mode |
| Razorpay order | `order_TzIS6OyW23yMb1` (₹80.00, status paid, 2 attempts: 1 failed, 1 captured) |
| Razorpay payment | `pay_TzIXdqXWIm0Cxs` |
| Method | netbanking (Razorpay test bank page, "Success") |
| Amount / currency | ₹80.00 (8000 paise), INR |
| Captured | 2026-11-12 14:32:41 UTC (Dashboard automatic capture) |
| State after testing | captured; `amount_refunded` 7800; `refund_status` partial |

## Refund requests (chronological)

All requests: `POST https://api.razorpay.com/v1/payments/pay_TzIXdqXWIm0Cxs/refund`, Basic auth with the Test
Mode key, `Content-Type: application/json`, body
`{"amount": <paise>, "speed": "normal", "receipt": "<receipt>", "notes": {"refund_source": "STAFF"}}`.

| # | Time (UTC) | Time (IST) | Amount | Already refunded before | X-Refund-Idempotency header | Result |
|---|---|---|---|---|---|---|
| 1 | 14:52:56 | 20:22:56 | ₹80.00 | ₹0 | sent, invalid format (contained ":") — **our bug, fixed** | 400 "The idempotency key must only contain alphanumeric characters, underscores, and hyphens." |
| 2 | 14:53:33 | 20:23:33 | ₹70.00 | ₹0 | sent, invalid format — **our bug, fixed** | 400, same message |
| 3 | 15:12:44 | 20:42:44 | ₹80.00 | ₹0 | sent, valid (32 hex characters) | **400 `BAD_REQUEST_ERROR` "invalid request sent"** |
| 4 | 15:29:07 | 20:59:07 | ₹80.00 | ₹0 | **not sent** | **400 `BAD_REQUEST_ERROR` "invalid request sent"** |
| 5 | 15:55:19 | 21:25:19 | ₹80.00 | ₹0 | not sent | **400 `BAD_REQUEST_ERROR` "invalid request sent"** — no source / step / reason / field returned |
| 6 | 16:08:00 | 21:38:00 | ₹30.00 | ₹0 | not sent | **processed** — `rfnd_TzKAQvUYP2m4Kx` |
| 7 | 16:08:34 | 21:38:34 | ₹48.00 | ₹30.00 | not sent | **processed** — `rfnd_TzKB2QgflQarW1` |
| 8 | 16:08:51 | 21:38:51 | ₹2.00 | ₹78.00 | not sent | **400 `BAD_REQUEST_ERROR` "invalid request sent"** — no source / step / reason / field returned |

Receipts used (unique per request): 3 `rf_6d3a32ff129544a49ba7c388be982f04`, 4 `rf_abfa80370d3f4da2a1edd7067c641158`,
5 `rf_45aa18834511405e8684dbc4ca0d53ef`, 6 `rf_70f44b6c2b144ba0ac63b94ae72e0b6a`, 7 `rf_074f95417cd8482eac512e5c9fdd054d`,
8 `rf_a98690754f20421f97de5c8a0ba0ab90`.

Razorpay's own records (read with the API on 2026-11-12) show no refund for requests 1–5 and 8, and the two
processed refunds 6 and 7. Webhooks `refund.created` / `refund.processed` were received and signature-verified
for 6 and 7.

## What we ruled out

- **Request format.** Six probe requests asking for ₹80.01 (one paise more than captured, which can never
  succeed) were sent with the exact body above, with and without the idempotency header, and with `speed`,
  `receipt` and `notes` removed one at a time. All six were answered "The refund amount provided is greater than
  amount captured" — i.e. they passed request validation. No refund was created.
- **Idempotency header.** Requests 4, 5 and 8 did not include `X-Refund-Idempotency`; they failed the same way.
- **Amount units.** Amounts are integers in paise (₹80 = 8000), matching the processed refunds 6 and 7.
- **Payment state.** The payment is `captured`; partial refunds on it succeed.

## Observed pattern (not a confirmed cause)

Every request whose amount equalled the **full remaining refundable amount** (₹80 when nothing was refunded;
₹2 when ₹78 was refunded) was refused. Every request that left a balance succeeded. We have not tested a full
refund from the Razorpay Dashboard, or a full refund on a card or UPI test payment.

## Questions for Razorpay

1. Why were requests 3, 4, 5 and 8 refused with "invalid request sent"? Is there a restriction on full (or
   balance-completing) refunds for Test Mode net banking payments, or on this account?
2. Should a full refund be requested without the `amount` parameter?
3. Is the idempotent-refund header (`X-Refund-Idempotency`) available on this account?
