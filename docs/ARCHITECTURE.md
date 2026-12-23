# Caffino Grand: architecture

## Overview

```
Browser ──HTTPS──▶ Cloudflare ──▶ Nginx (VPS)
                                   ├── /        ──▶ web  (Next.js 16, Node 24)
                                   └── /api, /ws ──▶ api (Spring Boot 4.1, Java 21)
                                                     ├── PostgreSQL 17 (Flyway)
                                                     ├── Redis 8 (cache, OTP / rate-limit counters)
                                                     └── RabbitMQ 4 (notifications, background jobs)
```

## Backend: modular monolith (`apps/api`)

Base package `in.caffinogrand.api`:

| Package | Responsibility |
|---|---|
| `common.api` | `ApiResponse` envelope used by every endpoint |
| `common.exception` | `ApiException` and `GlobalExceptionHandler` |
| `common.config` | Security, CORS, JPA auditing, OpenAPI, `caffino.*` properties |
| `common.persistence` | `BaseEntity`: UUID id, `created_at`, `updated_at`, optimistic-lock `version` |
| `system` | Public status endpoint |
| `auth`, `users`, `customers`, `staff` | Identity, roles, permissions |
| `menu` | Categories, items, customisations, availability |
| `orders`, `kitchen` | Orders, items, status history, pickup details, kitchen queue |
| `payments` | Razorpay, webhooks, reconciliation, refunds |
| `bookings`, `partyhall` | Table bookings, party hall enquiries and bookings |
| `notifications` | SMS provider interface (OTP); staff in-app notifications (Phase 10: stored in PostgreSQL, pushed over `/ws/notifications`; see [NOTIFICATIONS.md](NOTIFICATIONS.md)). WhatsApp and email have no provider yet |
| `analytics`, `settings`, `audit` | Reports and the overview dashboard (Phase 10; definitions in [REPORTS.md](REPORTS.md)), restaurant settings, audit logs |
| `marketing` | Coupons, coupon redemptions, reviews |

The database design (41 tables, ER diagram, constraints, migration rules) is in [`docs/database/`](database/).

Each module is split into `web` (controllers and DTOs), `service`, `domain` (entities) and `repository`. Modules call each other only through services and DTOs. Controllers never return JPA entities.

### Conventions
- The schema belongs to Flyway (`src/main/resources/db/migration/V{n}__{desc}.sql`). Hibernate runs with `ddl-auto=validate`.
- All times are stored and processed in UTC. The UI shows IST.
- Money is stored as `numeric(10,2)` in INR, or as integer paise for Razorpay amounts.
- Concurrency: optimistic locking (`@Version`) for edits. For bookings, PostgreSQL `EXCLUDE USING gist` constraints (extension `btree_gist`, enabled in V1) together with transactional checks prevent double booking. Payment confirmation and webhooks are idempotent: unique Razorpay order and payment ids, processed inside a transaction.
- Security: deny by default. Public paths are `/api/v1/public/**`, health, and docs (when enabled). Phase 3 adds OTP login, staff login (BCrypt), roles and permissions, secure HttpOnly cookies, CSRF, and Redis-backed rate limiting.

## Frontend (`apps/web`)

- Next.js 16 App Router with TypeScript and Tailwind CSS 4. Cache Components are enabled, so uncached data reads go inside `<Suspense>`.
- Design tokens live in `src/app/globals.css` (`@theme`), and fonts load through `next/font` (Inter, Playfair Display).
- `src/lib/api.ts` is the typed API client for the `ApiResponse` envelope. Server-side calls use `API_INTERNAL_URL` and browser calls use `NEXT_PUBLIC_API_BASE_URL`.
- Brand assets are in `public/brand/` and icons in `src/app/icon.png`, `apple-icon.png` and `public/icons/`.
