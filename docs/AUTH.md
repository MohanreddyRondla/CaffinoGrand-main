# Authentication, authorisation and security (Phase 3)

## 1. Architecture

```
Browser ── CG_SESSION cookie (HttpOnly) ──▶ Spring Security filter chain ──▶ controllers (@PreAuthorize)
        ── X-XSRF-TOKEN header (copied from the XSRF-TOKEN cookie) on POST/PUT/PATCH/DELETE
                                │
                                ├── Spring Session (Redis, indexed): session data, revocable per user
                                ├── Redis: rate-limit counters (hashed keys, no personal data)
                                └── PostgreSQL: users, roles, permissions, OTP hashes, audit_logs
```

- **Sessions are server-side.** The browser never holds a token it could leak. No credential, token or personal data is written to localStorage or sessionStorage (verified in the browser tests). Since Phase 6 the only stored item is the cart (`localStorage["cg-cart"]`): menu ids, quantities, notes and display hints, never a price the server trusts, never personal or payment data ([ORDERING.md](ORDERING.md)).
- **One login model, two account types.**
  - Customers: mobile number + OTP.
  - Staff: email + password.
  - Both produce an `AuthPrincipal` (user id, type, profile id, roles, permissions) stored in the session.
- **Authorities.**
  - `ROLE_CUSTOMER` or `ROLE_STAFF` (account type, used by URL rules).
  - `ROLE_<ROLE>` for each role.
  - Each permission code as-is (e.g. `staff.manage`).
- **Revocation.** Sessions are indexed by user id. The following end every session of the affected user immediately:
  - deactivation
  - role change
  - password change or reset
  - lockout

## 2. Customer OTP login

| Step | Endpoint | Behaviour |
|---|---|---|
| Request | `POST /api/v1/auth/customer/request-otp` `{ phone }` | Normalises to +91XXXXXXXXXX. Same 202 response for registered and new numbers. |
| Verify | `POST /api/v1/auth/customer/verify-otp` `{ phone, code }` | First success creates the account (registration). Starts the session. |
| Me | `GET /api/v1/auth/customer/me` | The logged-in customer. |
| Logout | `POST /api/v1/auth/customer/logout` | Ends the session and rotates the CSRF token. |

**OTP rules (defaults, configurable)**

| Rule | Value | Where enforced |
|---|---|---|
| Generation | 6 digits from `SecureRandom` | `OtpCodes` |
| Storage | HMAC-SHA256(server secret, phone \| purpose \| code), never the code. The database rejects anything that isn't 64 hex characters. | `OtpCodes`, `ck_vc_hash` |
| Expiry | 5 minutes | `OtpService` |
| Attempts | 5 per code, then the code is invalidated | `OtpService`, `ck_vc_attempts` |
| Single use / replay | Success sets `consumed_at`. Only unconsumed codes are ever matched. | `OtpService` |
| One live code | Issuing a code invalidates the previous one | `ux_vc_one_active` |
| Resend cooldown | 60 s per phone (429 `OTP_RESEND_TOO_SOON` + `Retry-After`) | `OtpService`, under a per-phone advisory lock |
| Per-phone cap | 5 codes per hour (429 `OTP_LIMIT_REACHED`) | `OtpService` |
| Per-IP limits | 10 requests and 30 verifications per 15 min (429 `RATE_LIMITED`) | `RateLimiter` (Redis) |
| Comparison | Constant-time | `MessageDigest.isEqual` |
| Enumeration | Request responses are identical for all valid numbers. Verify errors don't mention accounts. | |
| Account status | DISABLED or deleted customers get 403 `ACCOUNT_DISABLED`. Staff numbers get 403 `ACCOUNT_NOT_ELIGIBLE`. | `CustomerAuthService` |

Failed attempts are committed even though the request fails: the login transaction does not roll back for `AuthFailureException`.

## 3. SMS

| Provider (`SMS_PROVIDER`) | Use |
|---|---|
| `DISABLED` (default) | No SMS. OTP requests return 503 `SMS_UNAVAILABLE`. |
| `DEVELOPMENT` | **Local only.** The message, including the OTP, is written to the API log under the `DEV-SMS` logger. It is never returned by any API. **The application refuses to start with this provider under the `prod` profile** (verified). |
| *ProductionSmsProvider* | Interface for the approved Indian provider. It must send the DLT sender id (`SMS_SENDER_ID`), entity id (`SMS_DLT_ENTITY_ID`) and template id (`SMS_DLT_TEMPLATE_LOGIN_OTP`), read credentials only from the environment, and never log message text. **Not implemented until a provider is approved.** |

The login OTP text is configurable (`caffino.sms.login-otp.text`) and must match the registered DLT template exactly. Default: `{#otp#} is your Caffino Grand login OTP. It is valid for {#minutes#} minutes. Do not share it with anyone.`

## 4. Staff login

| Endpoint | Behaviour |
|---|---|
| `POST /api/v1/auth/staff/login` `{ email, password }` | Email is case-insensitive. Starts a staff session. |
| `GET /api/v1/auth/staff/me` | Staff profile, roles and permissions. |
| `POST /api/v1/auth/staff/password` `{ currentPassword, newPassword }` | Changes your own password and ends all your sessions. |
| `POST /api/v1/auth/staff/logout` | Ends the session. |

**Passwords**
- Hashed with BCrypt through Spring's delegating encoder (`{bcrypt}…`). Older formats are upgraded on login.
- Policy: 12–64 characters, at least one letter and one digit, not a common password, must not contain the email name.

**Lockout**
- 5 wrong passwords lock the account for 15 minutes and end its sessions.
- Unknown emails, wrong passwords and locked accounts all return the same 401 `INVALID_CREDENTIALS` and take the same BCrypt time. The lock is visible to the Owner in the admin and in the audit log.

**Rate limits:** 20 attempts per IP and 10 per account per 15 minutes.

**First Owner**
- There are no default credentials.
- Set `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD` and `BOOTSTRAP_OWNER_NAME`, then start the API once. The account is only created if no active Owner exists.
- Remove the variables afterwards.

## 5. Staff administration

| Endpoint | Permission | Notes |
|---|---|---|
| `GET /api/v1/admin/staff`, `GET /api/v1/admin/staff/{id}` | `staff.view` (Owner, Manager) | |
| `POST /api/v1/admin/staff` | `staff.manage` (Owner) | Email, name, roles, temporary password |
| `PATCH /api/v1/admin/staff/{id}` | `staff.manage` | Name, job title, employee code, `active`, `unlock` |
| `PATCH /api/v1/admin/staff/{id}/roles` | `staff.manage` | Replaces roles; ends the member's sessions |
| `PUT /api/v1/admin/staff/{id}/password` | `staff.manage` | Sets a new password; ends sessions; clears lockout |

**Guard rails**
- There is always at least one active Owner (`LAST_OWNER`).
- No self-deactivation (`CANNOT_DEACTIVATE_SELF`).
- An Owner cannot remove their own Owner role.
- Only OWNER, MANAGER and KITCHEN_STAFF can be assigned.
- Changes are serialised with an advisory lock.

## 6. Role and permission matrix

Seeded in V9. The server checks it on every request.

| Permission | Owner | Manager | Kitchen | Customer |
|---|:-:|:-:|:-:|:-:|
| dashboard.view | ✓ | ✓ | | |
| orders.view / accept / prepare / hand_over | ✓ | ✓ | ✓ | |
| orders.reject | ✓ | ✓ | | |
| orders.pause, orders.collect_payment | ✓ | ✓ | | |
| payments.view, payments.refund | ✓ | ✓ | | |
| menu.view, menu.manage, menu.toggle_availability | ✓ | ✓ | | |
| table_bookings.view / manage, tables.manage | ✓ | ✓ | | |
| party_hall.view / manage / record_payment | ✓ | ✓ | | |
| customers.view | ✓ | ✓ | | |
| customers.export | ✓ | | | |
| reports.view | ✓ | ✓ | | |
| coupons.manage, reviews.moderate | ✓ | ✓ | | |
| settings.view | ✓ | ✓ | | |
| settings.manage | ✓ | | | |
| staff.view | ✓ | ✓ | | |
| staff.manage | ✓ | | | |
| audit.view | ✓ | | | |
| customer.profile.manage / orders.place / bookings.create / reviews.write | | | | ✓ |

URL rules:

| Paths | Access |
|---|---|
| `/api/v1/public/**`, `GET /api/v1/auth/csrf`, the three login endpoints, health, API docs (local only) | Public |
| `/api/v1/auth/customer/**`, `/api/v1/customers/**` | Customer |
| `/api/v1/auth/staff/**`, `/api/v1/admin/**` | Staff, plus the permission on each method |
| Everything else | Denied |

**Customer data isolation:** every "own data" query takes the customer id from the session, never from the request. Another customer's record returns 404 (tested).

## 7. Sessions

| Setting | Customer | Staff | Configure |
|---|---|---|---|
| Idle timeout | 7 days | 8 hours | `CUSTOMER_SESSION_IDLE`, `STAFF_SESSION_IDLE` |
| Absolute lifetime | 30 days | 12 hours | `CUSTOMER_SESSION_ABSOLUTE`, `STAFF_SESSION_ABSOLUTE` |

**Cookies**

| Cookie | Attributes | Purpose |
|---|---|---|
| `CG_SESSION` | HttpOnly; SameSite=Lax; Path=/; Secure in production | Opaque session id |
| `XSRF-TOKEN` | readable by JavaScript; SameSite=Lax; Secure in production | CSRF token |

- At login the session id always changes (fixation protection) and the CSRF token is rotated in the same response.
- **Expiry handling:**
  - The API returns 401 `SESSION_EXPIRED` when an expired or revoked session cookie is presented.
  - It returns 401 `UNAUTHENTICATED` when there is no session.
  - The frontend shows "Your session has expired" and offers to log in again.

## 8. Other security settings

| Area | Setting |
|---|---|
| CSRF | Required on all POST/PUT/PATCH/DELETE, including login. Failure: 403 `CSRF_INVALID`. |
| CORS | Only `CORS_ALLOWED_ORIGINS` (local: `http://localhost:3000`), with credentials. Other origins: 403 on preflight. In production the frontend and API share one origin through Nginx. |
| Headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on `/api/**`, `Cache-Control: no-store`, HSTS on HTTPS. |
| Client IP | `getRemoteAddr()` with `server.forward-headers-strategy=framework`. In production **Nginx must set (not append) X-Forwarded-For**. |

**Audit events** (`audit_logs`; no passwords, OTPs, hashes, session ids or CSRF tokens; a guard rejects secret-like keys):
- `customer.registered` / `login` / `login_failed` / `logout` / `profile_updated`
- `staff.login` / `login_failed` / `account_locked` / `logout` / `password_changed` / `password_reset` / `created` / `updated` / `activated` / `deactivated` / `unlocked` / `roles_changed` / `owner_bootstrapped`

## 9. Frontend

| Route | Purpose |
|---|---|
| `/login` | Customer login: "Login or sign up" then "Enter the OTP" (approved designs; desktop and mobile) |
| `/admin/login` | Staff sign in (no approved design; reuses the approved login layout) |
| `/account` | Temporary account page (no design yet) with logout |
| `/admin` | Temporary admin landing page (replaced in Phase 8) with logout |
| `/unauthorized` | Shown on 403 |
| Global | `SessionExpiredNotice` on any `SESSION_EXPIRED`; `ConfirmDialog` for logout |

`src/lib/api.ts` handles cookies, the CSRF header (fetched on demand, retried once on `CSRF_INVALID`) and errors. `src/lib/auth.ts` provides typed auth calls. The UI only hides things for convenience; the API enforces every rule.

## 10. Error codes

| HTTP | Codes |
|---|---|
| 400 | `INVALID_PHONE`, `OTP_INVALID`, `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED`, `VALIDATION_FAILED`, `WEAK_PASSWORD`, `CURRENT_PASSWORD_INCORRECT`, `PASSWORD_UNCHANGED`, `ROLES_REQUIRED`, `INVALID_ROLE` |
| 401 | `UNAUTHENTICATED`, `SESSION_EXPIRED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN`, `CSRF_INVALID`, `ACCOUNT_DISABLED`, `ACCOUNT_NOT_ELIGIBLE` |
| 404 | `NOT_FOUND` |
| 409 | `EMAIL_IN_USE`, `LAST_OWNER`, `CANNOT_DEACTIVATE_SELF`, `CANNOT_REMOVE_OWN_OWNER_ROLE` |
| 429 | `RATE_LIMITED`, `OTP_RESEND_TOO_SOON`, `OTP_LIMIT_REACHED` (all with `Retry-After`) |
| 503 | `SMS_UNAVAILABLE` |

Swagger UI (local profile): http://localhost:8080/swagger-ui.html

## 11. Phase 10 admin endpoints and permissions

No permission was added or weakened: the new endpoints use the codes seeded in V9, and each is checked on the server
(`@PreAuthorize`) as well as hidden in the UI.

| Endpoints (`/api/v1/admin/…`) | Read | Change |
|---|---|---|
| `menu/summary`, `menu/categories`, `menu/items`, `menu/items/{id}` | `menu.view` | `menu.manage` (create, edit, reorder, delete an empty category, archive, restore); `PATCH menu/items/{id}/availability` needs `menu.toggle_availability` |
| `customers`, `customers/{id}`, `…/orders`, `…/table-bookings`, `…/hall-enquiries` | `customers.view` | none: the directory is read-only |
| `customers/{id}/payments` | `customers.view` **and** `payments.view` | – |
| `customers/export.csv` | `customers.export` (Owner) | – |
| `settings` | `settings.view` | `settings.manage` (Owner): `PUT settings/profile`, `hours/{restaurant|ordering}`, `ordering`, `charges`, `payments`, `policies` |
| `reports`, `reports/export.csv` | `reports.view`; the payment report and export also need `payments.view` | – |
| `dashboard` | `dashboard.view`; each section also needs the permission of its screen (`orders.view`, `payments.view`, `table_bookings.view`, `party_hall.view`), otherwise it is `null` | – |
| `notifications`, `…/unread-count`, `…/{id}/read`, `…/read-all`, `…/preferences` | any staff session; own rows only | own read state and preferences |
| WebSocket `/ws/notifications` | staff session, allowed origin | server → client only |

| Role | Menu | Customers | Reports | Settings | Dashboard | Notifications |
|---|---|---|---|---|---|---|
| Owner | view, manage, availability | view, export | all | view and change | all sections | all topics |
| Manager | view, manage, availability | view (no export) | all (holds `payments.view`) | view only | all sections | orders, payments, table bookings, party hall |
| Kitchen staff | none | none | none | none | none (the overview points them to Orders) | orders only |
| Customer / signed out | 403 / 401 on every admin endpoint | | | | | |

Settings safety: every change carries the `version` it was based on (409 `CONCURRENT_UPDATE` if someone else saved
first); home delivery, cash on delivery, payment keys and live mode are not part of any request and cannot be changed
from the browser.

New audit events: `menu.category_created` / `updated` / `deleted`, `menu.categories_reordered`, `menu.item_created` /
`updated` / `availability_changed` / `archived` / `restored`, `settings.profile_updated` / `hours_updated` /
`ordering_updated` / `payments_updated` / `policies_updated`, `customers.exported`, `reports.exported`,
`notifications.preferences_updated`. Texts (policies) are logged as "set / length", never their content; exports are
logged with row counts, never customer data.

New error codes: 400 `INVALID_PARAMETER`, `INVALID_FILTER`, `INVALID_SORT`, `INVALID_RANGE`, `INVALID_REPORT`,
`QUERY_TOO_LONG`, `HOURS_NOT_EDITABLE_HERE`; 409 `CATEGORY_NAME_TAKEN`, `CATEGORY_IN_USE`, `CATEGORY_ORDER_STALE`,
`ITEM_ARCHIVED`, `MENU_CONFLICT`, `CONCURRENT_UPDATE`.