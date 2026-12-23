# Party hall enquiries (Phase 8)

Customers send Party Hall enquiries, which require OTP verification. Staff run the pipeline:

**New → Quotation sent → (date held) → Confirmed / Lost**

Advances can be recorded manually (cash, UPI, bank transfer, card at counter) and, since Phase 9, paid online through Razorpay (Test Mode) together with the balance once confirmed. Online payment never confirms a booking: staff still confirm once the full advance is received. See [PAYMENTS.md](PAYMENTS.md) §3.

## 1. Decisions (approved)

| # | Decision | How it is built |
|---|---|---|
| A | OTP is required before submitting | Submitting is a customer-only endpoint. The contact phone is the verified login number. A signed-out visitor's form is kept in `sessionStorage` (`cg-hall-draft`) across the login. |
| B | Slots come from Party Hall hours | Each `business_hours` window with service `PARTY_HALL` is one bookable slot (e.g. lunch, dinner). |
| C | Temporary date hold | After the customer accepts the quotation, staff can **hold the date**. This sets status APPROVED and `hold_expires_at = now + hall_hold_hours`. The hold is visible to staff, blocks the slot for everyone else, and is released automatically when it expires (back to QUOTED). Without `hall_hold_hours`, holds are unavailable. |
| D | A quotation is a total plus an optional note | `quoted_amount`, `advance_required_amount` and `quotation_note`. The advance comes from the configured rule (percentage or fixed), but staff can change it. |
| E | Estimate | Package price × guests, shown only when the package has a price. It is labelled "Estimate – Not a quotation". |
| F | No confirmation without the full advance | The service refuses with `ADVANCE_NOT_RECEIVED`, and the database enforces the same rule (`ck_phb_confirm_paid`). There is no override. |
| G | Photos | Placeholders only. There are no uploads. |
| H | No response-time promise | The page says "Our team will contact you." |
| I | Setup is owner-only | Hall details, capacity, pricing, packages, slots, advance rule, notice, hold length and cancellation policy all need `settings.manage`. Enquiries use the existing `party_hall.*` permissions (owner and manager). |

**Nothing is invented.**
- Enquiries open only when the hall's **maximum guests** and **at least one slot** exist.
- Until then the original "Party hall enquiries open soon" page with the Contact link is shown **unchanged**, and the API publishes only `open: false`.
- Every optional value that is unset hides its feature:
  - minimum guests;
  - packages and prices;
  - minimum notice;
  - the advance rule;
  - the hold length;
  - the cancellation policy.

## 2. Database (V12, additive)

- **`restaurant_settings.hall_hold_hours`:** how long a date hold lasts. NULL means holds are unavailable.
- **`party_hall_bookings` gains:** `quotation_note`, `hold_expires_at` and `held_by_user_id`.
- **New checks:**
  - `ck_phb_advance_within_quote`: the advance is at most the quoted total;
  - `ck_phb_confirm_paid`: a CONFIRMED or COMPLETED booking must have received payments that cover the required advance. This also blocks voiding a payment that would leave a confirmed booking underpaid.
- **Index:** `ix_phb_hold_expiry` (partial, on holds).
- **Reused from V6 / V7, unchanged:**
  - `ex_phb_no_overlap`: APPROVED (held), CONFIRMED and COMPLETED windows of the hall cannot overlap;
  - `booking_payments` with `sync_hall_advance_paid`, which keeps `advance_paid_amount` equal to the received payments;
  - the manual-receipt rules: who recorded it and when, a unique reference per method, and RAZORPAY payments must link to a `payments` row.

## 3. Conflicts, holds and concurrency

- **Locking:** submitting, holding and confirming all lock the hall row first, so these operations run one at a time.
- **Holding and confirming:**
  - They first release every expired hold in the same transaction, so a late scheduler run can never block or allow the wrong booking.
  - Then they check the slot.
  - `ex_phb_no_overlap` is the final guarantee: a violation is answered with 409 `SLOT_UNAVAILABLE`.
- **Customer availability** ignores expired holds even before they are released.
- **`HoldExpiryJob`** runs every minute (`caffino.party-hall.hold-sweep`, default `PT1M`). For each expired hold it:
  - returns the enquiry to QUOTED;
  - records "Date hold expired" in the history;
  - writes the audit entry `party_hall.hold_expired`.
- **Tests prove it:**
  - two concurrent confirmations of one slot produce exactly one CONFIRMED;
  - two concurrent holds produce exactly one hold;
  - an expired hold is released inside a confirmation without the job running.

## 4. Payments

- **Phase 8 is manual recording** (`party_hall.record_payment`):
  - **Method:** cash, manual UPI, bank transfer or card at the counter.
  - **Reference:** required except for cash, and unique per method, ignoring case.
  - **Who and when:** the recording staff member and the time are stored.
  - **Limit:** total payments cannot exceed the quoted total.
  - **Voiding:** needs a reason. It is refused for online payments and when it would underpay a confirmed booking.
- **Phase 9 preparation:**
  - `Payment.forHallAdvance` creates the payment record.
  - `HallAdvancePayments.startOnlineAdvance` refuses while the gateway is not live, and nothing calls it.
  - `PaymentEventProcessor` now routes `PARTY_HALL_ADVANCE` payments to `HallAdvanceEvents`. A verified capture records a RECEIVED Razorpay booking payment once; repeats are ignored, and amount mismatches are refused. It never confirms the booking: staff still confirm.

## 5. Customer communication

- **No automatic messages:** no SMS, WhatsApp or email provider is configured, so nothing is sent automatically and nothing claims to be.
- **Customers** see the quotation (total, advance to confirm, amount received, note, hold expiry) on their enquiry page.
- **Staff** use the **Call** link and **WhatsApp** click-to-chat (`wa.me/<customer>?text=<message with the quotation>`) and send the message themselves.
- **"Chat on WhatsApp"** appears for customers only if the restaurant's WhatsApp number is set.

## 6. API

| Method and path | Permission | Purpose |
|---|---|---|
| `GET /api/v1/public/party-hall` | public | `open`, hall details, active packages, slots, notice, advance rule, cancellation policy (only configured values) |
| `GET /api/v1/public/party-hall/availability?date` | public, 120 per minute per IP | The day's slots with `available` (not confirmed or held) |
| `POST /api/v1/customers/me/party-hall/enquiries` | customer (OTP), 10 per hour per customer, 30 per hour per IP | Send an enquiry. Returns 201, or 200 for an identical repeat. Errors: `DUPLICATE_ENQUIRY`, `SLOT_UNAVAILABLE`, `PARTY_HALL_UNAVAILABLE`, field errors |
| `GET …/enquiries/{n}`, `POST …/enquiries/{n}/withdraw` | customer, own enquiries only (404 otherwise) | View with quotation; withdraw while open and nothing has been paid |
| `GET /api/v1/admin/party-hall/enquiries?status=all\|new\|quoted\|confirmed\|lost` | `party_hall.view` | List with counts and what is missing |
| `GET /api/v1/admin/party-hall/enquiries/{n}` | `party_hall.view` | Detail: quotation, payments, conflicting enquiries, history, allowed actions |
| `PUT …/{n}/note`, `POST …/{n}/quote`, `hold`, `release-hold`, `confirm`, `lost`, `cancel`, `complete` | `party_hall.manage` | Pipeline |
| `POST …/{n}/payments`, `POST …/{n}/payments/{id}/void` | `party_hall.record_payment` | Manual payments |
| `GET /api/v1/admin/party-hall/setup` | `party_hall.view` | Setup and `canEdit` |
| `PUT …/setup/hall`, `…/setup/rules`, `…/setup/slots`, `POST`/`PUT …/setup/packages` | `settings.manage` (owner) | Configuration |

Kitchen staff have none of these permissions. The browser test confirms the menu item is hidden, the page redirects, and the API returns 403.

**Audit log entries:**
- **Enquiry:** `party_hall.enquiry_created`, `enquiry_withdrawn`.
- **Pipeline:** `note_updated`, `quoted`, `held`, `hold_released`, `hold_expired`, `confirmed`, `lost`, `cancelled`, `completed`.
- **Payments and setup:** `payment_recorded`, `payment_voided`, `setup_updated`.

## 7. Screens

- **`/party-hall`** (Party Hall – Desktop / Mobile):
  - photo placeholders;
  - **About the hall**: capacity, number of packages, timings from the slots, location if the address is set;
  - **Packages**: price per person, minimum guests, inclusions, Select;
  - **1 Event details**: event type, date (from the notice limit), available slot, guests, budget;
  - **2 Your details**: name, verified mobile, email, requirements;
  - **Your enquiry** summary with the labelled estimate and **Send Enquiry**, and a mobile bottom bar.
- **`/party-hall/enquiries/[n]`** (Enquiry Sent):
  - status ("Enquiry received", "Quotation sent", "Date held", "Confirmed", …), details and the quotation block;
  - Chat on WhatsApp (if configured), View packages, Back to Home;
  - withdraw while allowed;
  - "This is not a confirmed booking until the advance is paid."
- **`/account/bookings`:** enquiries link to their page.
- **`/admin/party-hall`** (Admin – Party Hall):
  - filters All / New / Quotation sent / Confirmed / Lost with counts;
  - an enquiry table, with the detail panel beside it (a drawer below 1280 px). The panel has:
    - an internal note, Call and WhatsApp;
    - **Send / Revise quotation**, which offers the rule amount;
    - **Customer accepted – hold date (n h)** and **Release hold**;
    - **Record payment** and Void;
    - **Mark as confirmed (advance received)**, disabled with the amount still due;
    - **Mark as lost**, **Cancel booking**, **Mark event completed**, and the history;
  - **Hall setup** drawer, read-only for anyone but the owner.

## 8. Fix to earlier phases

`bg-gold-soft` and `bg-green-soft` were used since Phase 4 (the slot "Needs approval" state, gold badges, the orders board, Book a Table notices), but the theme only defined `brand-gold-soft` and `brand-green-soft`, so those backgrounds never rendered. Aliases with the same values were added to `globals.css`.

## 9. Business information still needed

**Required before enquiries open:**
- Hall capacity (maximum guests).
- At least one slot (Party Hall opening windows).

**Optional:**
- Minimum guests and hall description.
- Packages: name, price per person, minimum guests, inclusions.
- Hall base price and price per person (for quoting).
- Advance rule (percentage or fixed) and its value.
- Minimum notice in days.
- Hold length in hours. Without it, staff cannot hold dates.
- Cancellation policy.
- Restaurant address and WhatsApp number.
- An SMS, WhatsApp or email provider, if automatic messages are wanted later.

## 10. Test results (final run, 12 Nov 2026)

| Suite | Result |
|---|---|
| Backend (Maven, Testcontainers) | **181 / 181**: 158 earlier, `PartyHallApiTest` 22, plus the V12 migration test |
| TypeScript, ESLint | Pass, 0 problems |
| Vitest | **101 / 101**: 93 earlier + 8 in `party-hall.test.tsx` |
| Production build | Pass. `/dev/*` returns 404 |
| Responsive e2e (360–1920, now including the open Party Hall form, `/party-hall/enquiries/1` and `/admin/party-hall`) | **138 / 138** |
| Party hall e2e (`e2e/party-hall.mjs`) | **12 / 12** |
| Booking e2e (Phase 7) | **13 / 13** |
| Ordering e2e (Phase 6) | **13 / 13** |
| Website e2e | **17 / 17** |
| Auth e2e | **14 / 14** |

**`PartyHallApiTest` covers:**
- **Readiness:** nothing is published or accepted until capacity and slots exist; only configured values are published, and inactive packages are hidden.
- **Submission:** OTP only, using the verified phone; duplicates, including four concurrent identical submissions producing one enquiry; every validation rule; rate limits; ownership; withdrawal.
- **Pipeline and permissions:** kitchen staff refused; owner-only setup.
- **Quotation:** validation, and the customer sees it.
- **Holds:**
  - a hold blocks the slot for others;
  - expiry and automatic release, including the audit entry and history;
  - an expired hold is released inside a confirmation;
  - holds need a configured length, and staff can release them.
- **Confirmation:** needs the full advance, including the database check.
- **Concurrency:** concurrent confirmations and concurrent holds each produce exactly one winner.
- **Payments:** references, duplicates, the quote cap, voiding and the underpay guard.
- **Workflow:** lost, cancel and complete; the scheduled sweep.
- **Setup:** happy path and invalid input.
- **Phase 9 preparation:** online advance refused while not live; a verified capture is recorded once without confirming.

**Browser test hygiene.** The Party Hall test uses a temporary "E2E" hall setup. It refuses to run if real hall configuration exists. Afterwards it cancels and deletes its rows and restores the previous settings exactly. The database was verified empty after every run.

Screenshots are in `docs/design/screenshots/phase-8/`: `flows/`, `responsive/` and `design-reference/`.
