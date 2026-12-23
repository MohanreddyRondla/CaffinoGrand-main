# Caffino Grand — Phase 9.5 Step 2 report: shared components and admin shell

**Date:** 2026-11-13. **Scope:** Step 2 of [PREMIUM-UI-UX-AUDIT.md](PREMIUM-UI-UX-AUDIT.md) §J only.
**Not started:** Step 3 or any later step.

Related documents:
- Foundation (Step 1): [design/DESIGN-FOUNDATION.md](design/DESIGN-FOUNDATION.md).
- Component notes: [FRONTEND.md](FRONTEND.md) § "Phase 9.5 Step 2".
- Spec annotations: [design/COMPONENT-SPECS.md](design/COMPONENT-SPECS.md) §2.1, §2.2, §2.3, §4.11–4.14.

## 1. Summary

**Admin frame.**
- The admin area now has one persistent frame (`app/admin/layout.tsx`). The sidebar and top bar stay on screen
  between sections; there is no remount and no bare "Loading…" line.
- The session check is the same as before. It runs on every navigation, and each page still checks its own
  permission.

**Mobile drawer and top bar.**
- The mobile drawer lists every section the staff member may open, including Party hall and Payments, plus their
  name, role and Log out.
- The dead notification bell is removed.
- A skip link is added.
- Admin titles use Inter.

**Placeholder sections.**
- Menu, Customers, Reports and Settings now open admin-styled "Coming soon" pages instead of the customer 404.
- Unknown `/admin/…` addresses show an admin "page not found" inside the frame.

**Shared components** got consistent states and keyboard behaviour:
- Buttons and chips: pressed state and spec disabled styles.
- Dialogs: a scroll lock that is safe when one dialog opens over another, focus return, description wiring, and
  protection against duplicate submission.
- Toasts: errors stay until dismissed; others pause on hover or focus.
- Tooltip: Esc and description wiring.
- Dropdown: Home/End keys, and focus returns to the menu button.
- Fields: focus without layout shift.
- Badge: round dot.

**New primitives:** `Alert` (now behind `FormError` and `InfoBanner`) and `Card`.

**Admin boards:** the chip rows were invalid `tablist`s and are now `group`s.

**What did not change:** no API, data, permission, workflow, payment or business setting.

## 2. Files

**Created (13).**
- Pages:
  - `apps/web/src/app/admin/layout.tsx`
  - `apps/web/src/app/admin/not-found.tsx`
  - `apps/web/src/app/admin/[...rest]/page.tsx`
  - `apps/web/src/app/admin/menu/page.tsx`
  - `apps/web/src/app/admin/customers/page.tsx`
  - `apps/web/src/app/admin/reports/page.tsx`
  - `apps/web/src/app/admin/settings/page.tsx`
- Components:
  - `apps/web/src/components/admin/AdminFrame.tsx`
  - `apps/web/src/components/admin/ComingSoon.tsx`
  - `apps/web/src/components/ui/Alert.tsx`
  - `apps/web/src/components/ui/Card.tsx`
- Tests:
  - `apps/web/src/components/ui/shared.test.tsx` (19 tests)
  - `apps/web/src/components/admin/admin-shell.test.tsx` (18 tests)
- Browser test: `apps/web/e2e/admin-shell.mjs` (28 checks). Counted separately from the 13 above.
- Documentation: this report.
- Screenshots: 16 PNGs in `docs/design/screenshots/phase-9.5-step-2/`.

**Modified (22).**
- Admin shell:
  - `components/admin/AdminGate.tsx` (`AdminPage`, same props)
  - `components/admin/AdminShell.tsx`
  - `components/admin/AdminHeader.tsx`
  - `components/admin/AdminSidebar.tsx`
  - `components/admin/AdminParts.tsx`
  - `components/admin/DataTable.tsx`
- Shared UI:
  - `components/ui/Button.tsx`
  - `components/ui/Modal.tsx`
  - `components/ui/ConfirmDialog.tsx`
  - `components/ui/Toast.tsx`
  - `components/ui/Badge.tsx`
  - `components/ui/Feedback.tsx`
  - `components/ui/FormError.tsx`
  - `components/ui/Choice.tsx`
  - `components/ui/Field.tsx`
  - `components/ui/Dropdown.tsx`
- Other source:
  - `lib/permissions.ts`: the mobile-only subset was removed. **Permissions are unchanged.**
  - `app/globals.css`: two tokens added, `--spacing-topbar` 84px and `--admin-content-max` 1600px.
- Admin boards (role attribute only, `tablist` → `group`):
  - `app/admin/orders/OrdersBoard.tsx`
  - `app/admin/bookings/BookingsBoard.tsx`
  - `app/admin/party-hall/EnquiriesBoard.tsx`
  - `app/admin/payments/PaymentsBoard.tsx`
- Documentation:
  - `docs/FRONTEND.md`
  - `docs/design/COMPONENT-SPECS.md`
  - `docs/PREMIUM-UI-UX-AUDIT.md` (status marks only)

**Removed:** none. The `visibleAdminMobileNav` helper and the `mobile` flag on nav items were deleted from
`lib/permissions.ts`. They only chose which permitted items appeared in the drawer.

## 3. Components refined or consolidated

| Component | Change |
|---|---|
| `Button` | Pressed state (1px nudge plus darker fill; no movement with reduced motion). Disabled per spec for every variant (line fill or border, grey text) instead of a fade. Inert per-variant focus classes removed (the global 2px ring applies). Loading still blocks clicks. |
| `IconButton` | Sizes md 44 and sm 36. Variants ghost, outline, secondary and primary, each for light or dark surfaces. Pressed and disabled states. No duplicate `title`. |
| `Modal` / `Drawer` | Shared 40px close button, which works on white and deep-green drawers and is disabled while busy. Scroll lock is counted, so a modal over a drawer keeps the page locked. Focus returns to the opener. Drawer description wired as `aria-describedby`. Esc cannot close a busy dialog; a browser closing it anyway (repeated Esc) is handled. |
| `ConfirmDialog` | A second click within 800 ms is ignored, so `onConfirm` runs once even before the caller sets `busy`. Existing confirmations are unchanged. |
| `Toast` | Errors stay until dismissed. Success and info stay 6 s and pause while hovered or focused. 32px "Dismiss notification" button. Stack still capped at 3. |
| `Dropdown` | Home / End keys. 44px items with pressed and disabled styles. Selecting an item returns focus to the menu button, so a dialog it opens returns focus there. |
| `Tooltip` | Describes its trigger. Esc hides it without moving focus. Stays while hovered (WCAG 1.4.13). |
| `Chip` | Hover for selected and unselected chips, pressed and disabled styles; the count uses grey when disabled. |
| `Input` / `Textarea` / `Select`, `RadioGroup` card | Focus shows a 2px green edge (border plus inset ring) without shifting the layout. Verified in the browser: the input box did not move by any pixel. |
| `Badge` | 6px round dot (spec). |
| `EmptyState` | `headingLevel` prop (2, 3 or 4) for a correct page outline. Icon is decorative. |
| `Alert` (new) | Tones info, success, warning, error. Ink text on the tint and a tone icon. Optional title, action and role. `FormError` and `InfoBanner` are now built on it. |
| `Card` (new) | Shared surface (border, radius 12, padding scale, optional raised). Used by `StatCard`, `AdminPanel` and `ComingSoon`. |
| `StatCard` / `AdminPanel` / `DataTable` | `StatCard` value set in Inter (admin typography). `Skeleton` used for loading. Actions column header no longer wraps. |
| Admin boards | Status chip rows are `role="group"`; they were invalid `role="tablist"`. |

## 4. Admin shell improvements

**Desktop.**
- Persistent sidebar and top bar. The top bar uses the `h-topbar` token, Inter 28/600 for the title, and the muted
  meta line.
- Content is capped at 1600px and centred.
- The sidebar scrolls if it ever gets taller than the screen.
- Hover and pressed states on nav items. The gold active item is unchanged.
- The account menu has a 44px target.

**Mobile.**
- The drawer lists all permitted sections; Party hall and Payments now appear for Owner and Manager.
- The active item uses the sidebar's gold style.
- At the bottom: name and role, and Log out with confirmation.
- The drawer closes on navigation, on Esc and with the close button.
- Page scrolling is locked while the drawer is open, and focus returns to the menu button.
- The menu button sets `aria-expanded`, `aria-haspopup` and `aria-controls`.

**Loading.**
- First load shows a skeleton in the shape of the shell, with a screen-reader status message.
- Later navigations keep the frame on screen. The browser test watched the DOM during every sidebar navigation;
  the sidebar was the same element throughout and never disappeared.

**Session and permissions: behaviour kept the same.**
- `GET /auth/staff/me` runs on every navigation:
  - 401 → `/admin/login?next=…`;
  - network or server error → "Try again".
- The page's `requires` check still applies (missing permission → `/unauthorized`).
- The frame forgets the previous staff member when the login page opens.
- `/admin/login` renders without the frame.
- Server-side authorization is untouched.

## 5. Missing admin destinations

| Address | Who can open it (unchanged sidebar permission) | Shows |
|---|---|---|
| `/admin/menu` | `menu.view` (Owner, Manager) | "Menu is not available yet", with a description of the future section and "Back to overview" |
| `/admin/customers` | `customers.view` | same pattern |
| `/admin/reports` | `reports.view` | same pattern |
| `/admin/settings` | `settings.view` | same pattern |
| any other `/admin/…` | signed-in staff | "This admin page does not exist" inside the frame |

- Kitchen staff are sent to `/unauthorized`, as for any other section they cannot open.
- No figures, records, menu items, customers or settings are shown or invented.
- The real modules remain separate future features.

## 6. Accessibility improvements

- Admin skip link ("Skip to content") as the first Tab stop; it moves focus to `<main>`.
- Invalid ARIA removed: four `tablist`s with no tabs are now groups.
- The dead control (notification bell) is removed.
- Dialogs:
  - focus is contained (native modal `<dialog>`);
  - focus returns to the opener;
  - the description is announced;
  - Esc works, except while saving;
  - double submission is prevented.
- Error notifications no longer disappear on their own, and timed toasts pause on hover or focus.
- Tooltip meets WCAG 1.4.13 (dismissable, hoverable, persistent).
- Menus: Home/End keys, and focus returns to the menu button.
- Focus rings are measured in the browser:
  - 2px gold on the deep-green sidebar (Step 1 tokens);
  - 2px deep green on light surfaces.
- Drawer touch targets are 44px; icon buttons are 44 or 36px; toast dismiss is 32px.

## 7. Responsive verification

- `e2e/admin-shell.mjs` found **no horizontal overflow at 390, 768, 1024 or 1440px** on 7 admin screens:
  Overview, Orders, Table bookings, Party hall, Payments, Menu, Settings.
- The mobile drawer was checked at 390px.
- The existing `e2e/responsive.mjs` passed: **144 checks** on customer pages at 360–1440px, no overflow and no CSP
  violations.

## 8. Tests executed

Every result below comes from an actual run on 2026-11-13. Nothing is reported as passing that was not run.

| Check | Result |
|---|---|
| TypeScript (`next typegen && tsc --noEmit`) | **Pass** |
| ESLint | **Pass** (0 problems) |
| Vitest | **157 / 157** in 17 files: 120 existing + 19 shared-component + 18 admin-shell. Final three full runs: 2 passed 157/157; 1 had one timeout in the existing `payments.test.tsx` refund test (5.1 s against the 5 s default, under full parallel load). That test takes 1.5 s on its own and passes; see §10. |
| Production build (`next build`) | **Pass** (new routes: 4 placeholders and the admin catch-all) |
| `e2e/admin-shell.mjs` (new) | **28 / 28** |
| `e2e/auth-flow.mjs` | **14 / 14** |
| `e2e/booking.mjs` | **13 / 13** on the second run. The first run failed at "no slot for 8 guests" (slots still re-loading after the guest change); a run with a wait for the slots also passed. Booking pages were not changed in this step. |
| `e2e/party-hall.mjs` | **12 / 12** |
| `e2e/payments.mjs` (fake Razorpay on 127.0.0.1:4010, fake keys) | **13 / 13**: Payments panel, partial refund dialog, kitchen has no Payments access |
| `e2e/website.mjs` | **17 / 17** |
| `e2e/responsive.mjs` | **144 / 144**, no CSP violations |
| `e2e/csp-razorpay.mjs` | **Pass**. It loads the public Razorpay Checkout script with a dummy key; no order or payment is created. |
| `e2e/ordering.mjs` | **Failed 3 of 3 runs at check 6:** "Pay online must be selectable exactly when the API has online payments configured". See below. |
| Backend (`mvnw test`) | **Not run.** No backend file changed. The API was started (`spring-boot:run`) only to serve the e2e suites. |

**About the ordering failure.**
- **Where it happens.** The test reads the "Pay online" radio straight after the checkout form appears. The checkout
  options load from the API about 200 ms later.
- **When it shows up.** The API used for these runs had online payments configured, with the fake e2e keys needed by
  `payments.mjs`. Until the options load the option is disabled, so the check fails whenever online payments are
  configured.
- **Evidence.** A scratchpad copy of the suite that waits for the option first measured it enabled after **216 ms**,
  and then passed **13 / 13**. Those 13 include the kitchen board and the manager's order actions inside the new
  admin frame.
- **Why it is not a Step 2 regression.** The checkout page was not changed in Step 2; Step 1 only renamed its
  colour classes.
- **Status.** The repository test was **not** changed. Making it wait for the options to load is a small test fix,
  which needs your approval.

**Data safety.** Database counts before and after the runs:

| Item | Before | After |
|---|---|---|
| Order #28 | present | present |
| Payments | 1 | 1 |
| Refunds | 8 | 8 |
| Webhook events | 14 | 14 |
| Staff | 1 (Owner) | 1 (Owner) |
| E2E staff left behind | — | 0 |
| Online ordering | off | off (restored) |

Notes on the counts:
- Customer accounts went from 75 to **84**. The e2e suites' OTP sign-ins created 9 test customers. They were not
  deleted, as instructed.
- Audit rows were appended by the test actions; none was removed.
- The API and web server started for testing were stopped afterwards. The database, Redis and RabbitMQ containers
  were already running and were left as they were.

## 9. Screenshots

All in `docs/design/screenshots/phase-9.5-step-2/`:

| File | Shows |
|---|---|
| `01-admin-overview-1440` | Shell with the Overview page |
| `02-admin-menu-after-sidebar-navigation-1440` | After five client-side sidebar navigations |
| `03-admin-coming-soon-settings-1440` | Settings placeholder |
| `04-admin-not-found-1440` | Admin not-found |
| `05-admin-skip-link-focus-1440` | Skip link focused |
| `06-admin-sidebar-focus-1440` | Gold focus ring on the sidebar |
| `07-admin-user-menu-1440` | Account dropdown |
| `08-admin-logout-dialog-1440` | Confirm dialog |
| `09-admin-mobile-bar-390` | Mobile app bar |
| `10-admin-mobile-drawer-390` | Drawer for a manager: 9 sections and the account block |
| `11-admin-coming-soon-{390,768,1024,1440}` | Placeholder at the four widths |
| `12-admin-kitchen-drawer-390` | Drawer for kitchen staff: Orders only |
| `14-login-input-focus-390` | Input focus without layout shift |

All screens show the temporary "E2E Manager" / "E2E Kitchen" accounts. No real staff or customer data appears.

## 10. Known issues and deferred findings

- **Ordering e2e timing check:** see §8. It needs a test fix, with your approval.
- **Slow Vitest test:** the existing refund test in `components/orders/payments.test.tsx` types into a form and takes
  about 1.5 s; once, under full parallel load, it exceeded the 5 s default timeout. It passed on the other two full
  runs and on its own. Giving it a longer timeout is a small test change, also for your approval.
- **Typography: three places still use Playfair.**
  - Dialog and drawer titles, and `EmptyState` titles, are Playfair in both the customer site and the admin.
    Separating them by audience is part of the typography pass in later steps (audit P2-11).
  - The Overview empty panels therefore still show Playfair titles.
- **Overview content is unchanged** ("—" KPI cards, "No live orders" panels). Honest "not connected" wording is
  P1-16 (Step 6). Live figures are a future feature.
- **Partly resolved: these components exist but are not yet adopted on every screen.**
  - `Alert`, `Card`, `Skeleton` and `IconButton` (P1-25, P1-26, P2-32, P2-33).
  - The hand-rolled inputs (P2-34).
  - Screen migrations belong to Steps 3–7.
- **Toasts** still appear at the top on mobile. The new persistence and pause behaviour is done; the position is
  P1-24's remaining part.
- **Not done in this step** (audit P2/P3, left for later steps): a shared `ReasonDialog`, dialog and toast enter/exit
  motion, checkbox/radio spec borders, and the role-based landing page after login (P2-19).
- **Leftover classes:** `focus-visible:outline-*` classes remain on a few customer components. They have no effect,
  because the global ring wins (Step 1); they will be removed when those screens are refined.
- **The admin `[...rest]` catch-all** returns its not-found page with HTTP 200 (streamed `notFound()`, as with the
  existing customer pages). The page content and `noindex` are correct.

## 11. Confirmation

- **Unchanged:** backend code, APIs, database schema and migrations, payment processing, Razorpay configuration,
  refund records, authentication, sessions, roles and permissions, `.env` files, secrets, infrastructure,
  production settings and `designs/`.
- **No records altered or deleted:** order #28 and its payment, transaction, webhook and refund history, the audit
  history, the Owner account and customer records.
- **Feature switches unchanged:** live Razorpay, online ordering, table booking and Party Hall enquiries all remain
  disabled.
- **Step 3 has not been started.**
